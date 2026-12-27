import { useEffect, useRef, useState } from "react";
import { LoaderCircle, MapPin, Search } from "lucide-react";

export default function RestaurantLocationPicker({
  address,
  location,
  disabled,
  onAddressChange,
  onSelect
}) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const controllerRef = useRef(null);
  const lastSearchAtRef = useRef(0);

  useEffect(() => () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  async function searchAddress(event) {
    event.preventDefault();

    const query = address.trim();

    if (query.length < 5) {
      setError("Enter at least 5 characters to search for an address.");
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError("");
    setResults([]);

    try {
      const delay = Math.max(
        0,
        1000 - (Date.now() - lastSearchAtRef.current)
      );

      if (delay > 0) {
        await new Promise(resolve => window.setTimeout(resolve, delay));
      }

      if (controller.signal.aborted) {
        return;
      }

      lastSearchAtRef.current = Date.now();
      const params = new URLSearchParams({
        q: query,
        format: "jsonv2",
        limit: "5"
      });
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?${params}`,
        {
          signal: controller.signal,
          headers: {
            Accept: "application/json"
          }
        }
      );

      if (!response.ok) {
        throw new Error("Address lookup is temporarily unavailable.");
      }

      const payload = await response.json();
      const matches = Array.isArray(payload)
        ? payload.filter(result => {
            const latitude = Number(result.lat);
            const longitude = Number(result.lon);

            return result.display_name &&
              Number.isFinite(latitude) &&
              Math.abs(latitude) <= 90 &&
              Number.isFinite(longitude) &&
              Math.abs(longitude) <= 180;
          })
        : [];

      if (!matches.length) {
        setError("No matching addresses found. Try a more specific search.");
        return;
      }

      setResults(matches);
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(
          requestError.message ||
          "Unable to search addresses. Please try again."
        );
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <div>
      <label
        htmlFor="signup-restaurant-address"
        className="mb-2 block text-sm font-semibold text-gray-700"
      >
        Restaurant address
      </label>
      <textarea
        id="signup-restaurant-address"
        value={address}
        onChange={event => {
          onAddressChange(event.target.value);
          setResults([]);
          setError("");
        }}
        placeholder="Search and select the restaurant pickup address"
        autoComplete="street-address"
        required
        minLength={5}
        maxLength={500}
        rows={3}
        disabled={disabled}
        className="w-full rounded-xl border border-gray-300 p-3 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500 disabled:bg-gray-50"
      />

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={searchAddress}
          disabled={disabled || loading || address.trim().length < 5}
          className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          {loading
            ? <LoaderCircle size={16} className="animate-spin" />
            : <Search size={16} />}
          {loading ? "Searching..." : "Find address"}
        </button>

        {location && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
            <MapPin size={14} />
            Pickup coordinates selected
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {results.length > 0 && (
        <ul className="mt-3 divide-y overflow-hidden rounded-xl border">
          {results.map(result => (
            <li key={result.place_id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onSelect({
                    address: result.display_name,
                    latitude: Number(result.lat),
                    longitude: Number(result.lon)
                  });
                  setResults([]);
                  setError("");
                }}
                className="w-full px-3 py-3 text-left text-sm text-gray-700 hover:bg-red-50 disabled:opacity-50"
              >
                {result.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 text-xs text-gray-500">
        Select a search result to set your pickup coordinates. Address lookup
        uses OpenStreetMap Nominatim; availability and coverage may vary.
      </p>
    </div>
  );
}
