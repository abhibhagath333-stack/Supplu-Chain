import type { Coordinates, GeoLocationDetail } from '@/types/shipment';

export interface HubPreset {
  name: string;
  city: string;
  state: string;
  country: 'India';
  pinCode: string;
  coordinates: Coordinates;
}

export const HUB_PRESETS: HubPreset[] = [
  {
    name: 'Bengaluru, Karnataka (560001)',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    pinCode: '560001',
    coordinates: { lat: 12.9716, lng: 77.5946 },
  },
  {
    name: 'Chennai, Tamil Nadu (600001)',
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    pinCode: '600001',
    coordinates: { lat: 13.0827, lng: 80.2707 },
  },
  {
    name: 'Hyderabad, Telangana (500001)',
    city: 'Hyderabad',
    state: 'Telangana',
    country: 'India',
    pinCode: '500001',
    coordinates: { lat: 17.385, lng: 78.4867 },
  },
  {
    name: 'Mumbai, Maharashtra (400001)',
    city: 'Mumbai',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '400001',
    coordinates: { lat: 19.076, lng: 72.8777 },
  },
  {
    name: 'Pune, Maharashtra (411001)',
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '411001',
    coordinates: { lat: 18.5204, lng: 73.8567 },
  },
  {
    name: 'New Delhi, Delhi (110001)',
    city: 'New Delhi',
    state: 'Delhi',
    country: 'India',
    pinCode: '110001',
    coordinates: { lat: 28.6139, lng: 77.209 },
  },
  {
    name: 'Kolkata, West Bengal (700001)',
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    pinCode: '700001',
    coordinates: { lat: 22.5726, lng: 88.3639 },
  },
  {
    name: 'Ahmedabad, Gujarat (380001)',
    city: 'Ahmedabad',
    state: 'Gujarat',
    country: 'India',
    pinCode: '380001',
    coordinates: { lat: 23.0225, lng: 72.5714 },
  },
  {
    name: 'Kochi, Kerala (682001)',
    city: 'Kochi',
    state: 'Kerala',
    country: 'India',
    pinCode: '682001',
    coordinates: { lat: 9.9312, lng: 76.2673 },
  },
  {
    name: 'Coimbatore, Tamil Nadu (641001)',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    country: 'India',
    pinCode: '641001',
    coordinates: { lat: 11.0168, lng: 76.9558 },
  },
  {
    name: 'Jaipur, Rajasthan (302001)',
    city: 'Jaipur',
    state: 'Rajasthan',
    country: 'India',
    pinCode: '302001',
    coordinates: { lat: 26.9124, lng: 75.7873 },
  },
  {
    name: 'Nagpur, Maharashtra (440001)',
    city: 'Nagpur',
    state: 'Maharashtra',
    country: 'India',
    pinCode: '440001',
    coordinates: { lat: 21.1458, lng: 79.0882 },
  },
  {
    name: 'Patna, Bihar (800001)',
    city: 'Patna',
    state: 'Bihar',
    country: 'India',
    pinCode: '800001',
    coordinates: { lat: 25.5941, lng: 85.1376 },
  },
];

export const SUPPLIER_PRESETS = [
  'Bharat Paper Traders',
  'Deccan Paper Mills',
  'Southern Office Supplies',
  'Western Paper Distributors',
  'Eastern Paper Solutions',
  'National Stationery Suppliers',
];

export const CATEGORY_PRESETS = [
  'A4 Copier Paper',
  'A3 Printing Paper',
  'Premium Office Paper',
  'Recycled Paper',
  'Kraft Paper',
  'Notebook Paper',
  'Bond Paper',
  'Thermal Paper Rolls',
];

export function toGeoLocationDetail(hub: HubPreset): GeoLocationDetail {
  return {
    city: hub.city,
    state: hub.state,
    country: hub.country,
    pinCode: hub.pinCode,
    lat: hub.coordinates.lat,
    lng: hub.coordinates.lng,
  };
}
