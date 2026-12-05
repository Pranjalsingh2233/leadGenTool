const axios = require('axios');
const logger = require('./logger');

const getCountriesFromAPI = async () => {
    try {
        const { data } = await axios.get("https://www.apicountries.com/countries");

        const formattedCountries = data.map(country => ({
            name: country.name,
            isoCode: country.alpha2Code
        }));

        return formattedCountries;
    } catch (error) {
        const apiErrorDetails = error.response?.data || error.message;
        logger.error("Failed to fetch countries", { details: apiErrorDetails });
        throw error;
    }
}

/**
 * Geocodes a location string using the Mapbox Geocoding API.
 * @param {string} location - The address or place name to geocode.
 * @returns {Promise<{ latitude: number, longitude: number } | null>} - Coordinates or null if not found.
 */
const getGeocodingFromMapbox = async (location) => {
    try {
        const accessToken = process.env.MAPBOX_ACCESS_TOKEN;
        const encodedLocation = encodeURIComponent(location);
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodedLocation}.json?access_token=${accessToken}&limit=1`;

        const { data } = await axios.get(url);

        if (!data.features || data.features.length === 0) {
            return null;
        }

        const [longitude, latitude] = data.features[0].geometry.coordinates;

        return { latitude, longitude };
    } catch (error) {
        const apiErrorDetails = error.response?.data || error.message;
        console.error("Failed to geocode location with Mapbox", { details: apiErrorDetails });
        throw error;
    }
};

const queryNominatim = async (query) => {
    const baseUrl = "https://nominatim.openstreetmap.org/search";
    const params = new URLSearchParams({
        addressdetails: "1",
        q: query,
        format: "jsonv2",
        limit: "1",
    });

    const { data } = await axios.get(`${baseUrl}?${params}`, {
        headers: {
            "User-Agent": "LeadGenPro/1.0 (lead-search-geocoder)",
        },
        timeout: 10000,
    });

    return Array.isArray(data) && data.length > 0 ? data[0] : null;
};

const getGeocodeAddress = async function (address) {
    if (!address || !String(address).trim()) {
        return null;
    }

    const radiusMap = {
        country: 500,
        state: 50,
        region: 50,
        province: 50,
        county: 30,
        city: 15,
        town: 8,
        borough: 8,
        village: 4,
        suburb: 4,
        neighbourhood: 1.5,
        road: 0.5,
    };

    try {
        let match = await queryNominatim(String(address).trim());

        // Fallback 1: if "State, Country" had no exact match, try stripped parentheses or just the country part
        if (!match && String(address).includes(",")) {
            const parts = String(address)
                .split(",")
                .map((p) => p.replace(/\([^)]*\)/g, "").trim())
                .filter(Boolean);
            if (parts.length > 1) {
                match = await queryNominatim(parts.join(", "));
                if (!match) {
                    match = await queryNominatim(parts[parts.length - 1]);
                }
            }
        } else if (!match && /\([^)]*\)/.test(String(address))) {
            const cleaned = String(address).replace(/\([^)]*\)/g, "").trim();
            if (cleaned) {
                match = await queryNominatim(cleaned);
            }
        }

        // Fallback 2: Mapbox if configured
        if (!match && process.env.MAPBOX_ACCESS_TOKEN) {
            const mb = await getGeocodingFromMapbox(address);
            if (mb) {
                return { lat: mb.latitude, lon: mb.longitude, radius: 50 };
            }
        }

        if (!match || !match.lat || !match.lon) {
            return null;
        }

        const placeType = match.addresstype || match.type;
        const radius = radiusMap[placeType] || 100;

        return { lat: match.lat, lon: match.lon, radius };
    } catch (error) {
        logger.error("Error during geocoding:", error.message);
        return null;
    }
};

module.exports = { getCountriesFromAPI, getGeocodingFromMapbox, getGeocodeAddress };
