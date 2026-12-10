import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { Crosshair, MapPin, Search, Star, Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { ApiError } from '../api/httpClient';
import type { GeocodingPlace, SavedLocation } from '../domain/types';
import { reverseGeocodeSafely, searchLocations } from '../geocoding/geocodingService';
import { useSettings } from '../state/useSettings';

interface LocationManagerProps {
  onLocationSelected: (location: SavedLocation) => void;
  showSavedList?: boolean;
  compact?: boolean;
}

type GeoState =
  | { status: 'idle' }
  | { status: 'requesting' }
  | { status: 'error'; message: string };

export function LocationManager({
  onLocationSelected,
  showSavedList = true,
  compact = false,
}: LocationManagerProps) {
  const { settings, toggleFavoriteLocation, removeSavedLocation, showToast } = useSettings();

  const searchInputId = useId();

  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<GeocodingPlace[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [attribution, setAttribution] = useState<{ label: string; url?: string } | null>(null);
  const [geoState, setGeoState] = useState<GeoState>({ status: 'idle' });

  const searchAbortRef = useRef<AbortController | null>(null);
  const geoAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      geoAbortRef.current?.abort();
    };
  }, []);

  const handleSearchSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchError('Enter a city or town name to search.');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    setSubmittedQuery(trimmed);

    try {
      const outcome = await searchLocations(trimmed, controller.signal);
      if (controller.signal.aborted) return;
      setResults(outcome.places);
      setAttribution({
        label: outcome.provider.attributionLabel,
        url: outcome.provider.attributionUrl,
      });
    } catch (err) {
      if (err instanceof ApiError && err.category === 'aborted') {
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setResults([]);
      setSearchError(
        err instanceof ApiError
          ? err.userMessage
          : 'Unable to search cities right now.',
      );
    } finally {
      if (searchAbortRef.current === controller) {
        setSearching(false);
      }
    }
  };

  const handleSelectPlace = (place: GeocodingPlace) => {
    const location: SavedLocation = {
      id: place.id,
      name: place.name,
      region: place.region,
      country: place.country,
      displayName: place.displayName,
      latitude: place.latitude,
      longitude: place.longitude,
      source: 'search',
    };
    onLocationSelected(location);
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoState({
        status: 'error',
        message: 'Location services are not supported in this browser.',
      });
      return;
    }

    geoAbortRef.current?.abort();
    const controller = new AbortController();
    geoAbortRef.current = controller;

    setGeoState({ status: 'requesting' });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (controller.signal.aborted) return;
        const { latitude, longitude } = position.coords;

        void (async () => {
          const resolved = await reverseGeocodeSafely(latitude, longitude, controller.signal);
          if (controller.signal.aborted) return;

          const gpsLocation: SavedLocation = {
            id: `gps-${latitude.toFixed(4)}-${longitude.toFixed(4)}`,
            name: resolved.name,
            region: resolved.region,
            country: resolved.country,
            displayName: resolved.displayName,
            latitude,
            longitude,
            source: 'gps',
          };

          setGeoState({ status: 'idle' });
          if (resolved.reverseFailed) {
            showToast('GPS coordinates captured; place lookup unavailable.', 'warn');
          }
          onLocationSelected(gpsLocation);
        })();
      },
      (err) => {
        if (controller.signal.aborted) return;
        let message = 'Unable to determine your location.';
        if (err.code === err.PERMISSION_DENIED) {
          message = 'Location permission denied. Allow access in browser settings or search below.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          message = 'Location unavailable on this device. Search for a city below.';
        } else if (err.code === err.TIMEOUT) {
          message = 'Location request timed out. Try again or search below.';
        }
        setGeoState({ status: 'error', message });
      },
      {
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 60_000,
      },
    );
  };

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      <div>
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          onClick={handleUseCurrentLocation}
          disabled={geoState.status === 'requesting'}
        >
          <Crosshair size={18} aria-hidden="true" />
          {geoState.status === 'requesting' ? 'Detecting coordinates…' : 'Use my location'}
        </button>
        {geoState.status === 'error' && (
          <p
            role="alert"
            className="status-banner status-banner-error"
            style={{ marginTop: 'var(--space-2)', marginBottom: 0 }}
          >
            {geoState.message}
          </p>
        )}
      </div>

      <form onSubmit={(e) => void handleSearchSubmit(e)} className="field-group" noValidate>
        <label htmlFor={searchInputId} className="field-label">
          Search for a city or town
        </label>
        <div className="location-search-container">
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <input
              id={searchInputId}
              type="search"
              className="input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchError(null);
              }}
              placeholder="e.g., Silchar, London, Kuala Lumpur"
              autoComplete="off"
            />
            <button type="submit" className="btn btn-secondary" disabled={searching}>
              <Search size={17} aria-hidden="true" />
              <span>{searching ? 'Searching…' : 'Search'}</span>
            </button>
          </div>

          {(() => {
            const trimmedQuery = query.trim();
            const lowerQuery = trimmedQuery.toLowerCase();
            const matchingSaved =
              trimmedQuery.length > 0
                ? settings.savedLocations.filter((loc) =>
                    loc.displayName.toLowerCase().includes(lowerQuery),
                  )
                : [];
            const isShowingCurrentResults =
              trimmedQuery.length > 0 &&
              hasSearched &&
              trimmedQuery.toLowerCase() === submittedQuery.toLowerCase();
            const showDropdown =
              trimmedQuery.length > 0 &&
              (searching ||
                isShowingCurrentResults ||
                matchingSaved.length > 0 ||
                !isShowingCurrentResults);

            if (!showDropdown) {
              return null;
            }

            return (
              <div
                className="location-dropdown"
                role="region"
                aria-label="Location search suggestions and results"
              >
                {searching && (
                  <div className="location-dropdown-label" role="status">
                    Searching for “{submittedQuery}”…
                  </div>
                )}

                {!searching && !isShowingCurrentResults && (
                  <button
                    type="submit"
                    className="location-dropdown-item location-dropdown-submit"
                  >
                    <Search size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                    <span>Search cities for “{trimmedQuery}”</span>
                  </button>
                )}

                {!searching &&
                  !isShowingCurrentResults &&
                  matchingSaved.map((loc) => (
                    <button
                      key={`match-${loc.id}`}
                      type="button"
                      className="location-dropdown-item"
                      onClick={() => onLocationSelected(loc)}
                    >
                      <span className="prayer-row-name-wrap">
                        <span className="prayer-row-name">{loc.displayName}</span>
                        <span className="prayer-row-note">Saved</span>
                      </span>
                      <span className="badge badge-neutral">Select</span>
                    </button>
                  ))}

                {isShowingCurrentResults && !searching && !searchError && results.length === 0 && (
                  <p className="field-hint" role="status" style={{ padding: '4px 8px' }}>
                    No places found for “{submittedQuery}”.
                  </p>
                )}

                {isShowingCurrentResults && results.length > 0 && (
                  <>
                    <div className="location-dropdown-label">Fetched locations</div>
                    {results.map((place) => (
                      <button
                        key={place.id}
                        type="button"
                        className="location-dropdown-item"
                        onClick={() => handleSelectPlace(place)}
                      >
                        <span className="prayer-row-name-wrap">
                          <span className="prayer-row-name">{place.displayName}</span>
                          <span className="prayer-row-note">
                            {place.latitude.toFixed(4)}°, {place.longitude.toFixed(4)}°
                          </span>
                        </span>
                        <span className="badge badge-neutral">Select</span>
                      </button>
                    ))}
                    {attribution && (
                      <p className="field-hint" style={{ padding: '4px 8px 0' }}>
                        {attribution.label}
                        {attribution.url ? (
                          <>
                            {' '}
                            (
                            <a href={attribution.url} target="_blank" rel="noopener noreferrer">
                              OpenStreetMap contributors
                            </a>
                            )
                          </>
                        ) : null}
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </form>

      {searchError && (
        <p role="alert" className="status-banner status-banner-error" style={{ margin: 0 }}>
          {searchError}
        </p>
      )}

      {showSavedList && settings.savedLocations.length > 0 && !compact && (
        <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
          <p className="field-label" style={{ margin: 0 }}>
            Saved locations
          </p>
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'grid',
              gap: 'var(--space-2)',
            }}
          >
            {settings.savedLocations.map((loc) => {
              const isCurrent = loc.id === settings.location.id;
              return (
                <li
                  key={loc.id}
                  className={`prayer-row ${isCurrent ? 'prayer-row-active' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onLocationSelected(loc)}
                    style={{
                      background: 'transparent',
                      border: 0,
                      textAlign: 'left',
                      flex: 1,
                      minWidth: 0,
                      minHeight: 'var(--touch-target)',
                      padding: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                    }}
                  >
                    <span className="prayer-row-name">
                      <MapPin size={15} aria-hidden="true" />
                      <span>{loc.displayName}</span>
                    </span>
                    <span className="prayer-row-note">
                      {loc.source === 'default'
                        ? 'Default'
                        : loc.source === 'gps'
                          ? 'GPS'
                          : 'Saved'}
                      {loc.timezone ? ` · ${loc.timezone}` : ''}
                    </span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={
                        loc.isFavorite
                          ? `Remove ${loc.name} from favorites`
                          : `Star ${loc.name} as favorite`
                      }
                      aria-pressed={Boolean(loc.isFavorite)}
                      onClick={() => toggleFavoriteLocation(loc.id)}
                    >
                      <Star
                        size={16}
                        aria-hidden="true"
                        fill={loc.isFavorite ? 'currentColor' : 'none'}
                      />
                    </button>
                    {!(
                      isCurrent &&
                      loc.id === APP_CONFIG.defaultLocation.id &&
                      settings.savedLocations.length <= 1
                    ) && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove saved location ${loc.name}`}
                        onClick={() => removeSavedLocation(loc.id)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
