import { useCallback, useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { Crosshair, Loader2, MapPin, Search, Star, Trash2 } from 'lucide-react';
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

const AUTOCOMPLETE_DEBOUNCE_MS = 280;
const MIN_QUERY_LENGTH = 2;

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
  const [geoState, setGeoState] = useState<GeoState>({ status: 'idle' });

  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const geoAbortRef = useRef<AbortController | null>(null);

  const executeSearch = useCallback(async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setSearchError(null);
    setSubmittedQuery(trimmed);

    try {
      const outcome = await searchLocations(trimmed, controller.signal);
      if (controller.signal.aborted || searchAbortRef.current !== controller) return;
      setResults(outcome.places);
      setHasSearched(true);
    } catch (err) {
      if (controller.signal.aborted || searchAbortRef.current !== controller) {
        return;
      }
      if (err instanceof ApiError && err.category === 'aborted') {
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setResults([]);
      setHasSearched(true);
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
  }, []);

  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
      return;
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void executeSearch(trimmed);
    }, AUTOCOMPLETE_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [query, executeSearch]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      searchAbortRef.current?.abort();
      geoAbortRef.current?.abort();
    };
  }, []);

  const handleSearchSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setSearchError('Enter at least 2 characters to search.');
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    void executeSearch(trimmed);
  };

  const handleSelectPlace = (place: GeocodingPlace) => {
    const location: SavedLocation = {
      id: place.id,
      name: place.name,
      region: place.region,
      country: place.country,
      countryCode: place.countryCode,
      displayName: place.displayName,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone,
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
            countryCode: resolved.countryCode,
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

  const trimmedQuery = query.trim();
  const isCurrentResultSet =
    hasSearched && !searching && !searchError && submittedQuery.toLowerCase() === trimmedQuery.toLowerCase();
  const showDropdown = trimmedQuery.length >= MIN_QUERY_LENGTH && isCurrentResultSet;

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

      <form onSubmit={handleSearchSubmit} className="field-group" noValidate>
        <label htmlFor={searchInputId} className="field-label">
          Search for a city or town
        </label>
        <div className="location-search-container">
          <div className="search-input-wrap">
            <input
              id={searchInputId}
              type="text"
              role="searchbox"
              enterKeyHint="search"
              className="input search-input-field"
              value={query}
              onChange={(e) => {
                const nextValue = e.target.value;
                setQuery(nextValue);
                setSearchError(null);
                if (nextValue.trim().length < MIN_QUERY_LENGTH) {
                  searchAbortRef.current?.abort();
                  searchAbortRef.current = null;
                  setSearching(false);
                  setResults([]);
                  setHasSearched(false);
                  setSubmittedQuery('');
                }
              }}
              placeholder="e.g., Silchar, London, Makkah"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <span
              className={`search-input-icon ${searching ? 'search-input-icon-active' : ''}`}
              aria-hidden="true"
            >
              {searching ? (
                <Loader2 size={18} className="search-icon-spinning" />
              ) : (
                <Search size={18} />
              )}
            </span>
          </div>

          {searching && (
            <span className="sr-only" role="status">
              Searching for {trimmedQuery}
            </span>
          )}

          {showDropdown && (
            <div
              className="location-dropdown"
              role="region"
              aria-label="Fetched location suggestions"
            >
              {results.length === 0 ? (
                <p className="field-hint" role="status" style={{ padding: '6px 8px' }}>
                  No places found for “{submittedQuery}”.
                </p>
              ) : (
                results.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    className="location-dropdown-item"
                    onClick={() => handleSelectPlace(place)}
                  >
                    <span className="prayer-row-name">{place.displayName}</span>
                    <span className="badge badge-neutral">Select</span>
                  </button>
                ))
              )}
            </div>
          )}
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
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove saved location ${loc.name}`}
                      onClick={() => removeSavedLocation(loc.id)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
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
