export const INDIA_DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];
export const INDIA_DEFAULT_ZOOM = 5;

export const INDIA_STATES_AND_UTS: string[] = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

export interface IndianAddressComponents {
  streetName?: string | null;
  locality?: string | null;
  city?: string | null;
  taluk?: string | null;
  district?: string | null;
  state?: string | null;
  pinCode?: string | null;
  country?: string | null;
}

/**
 * Formats an address in standard Indian administrative order without inventing
 * missing parts or repeating identical adjacent names (e.g. Karur city & Karur district):
 * Road/Street, Village/Locality, City/Town, Taluk/Subdistrict, District, State, PIN Code, India.
 */
export function formatIndianAddress(parts: IndianAddressComponents): string {
  const ordered = [
    parts.streetName,
    parts.locality,
    parts.city,
    parts.taluk,
    parts.district,
    parts.state,
    parts.pinCode,
    parts.country || 'India',
  ]
    .map((p) => (p ?? '').trim())
    .filter((p) => p.length > 0);

  const deduped: string[] = [];
  for (const segment of ordered) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.toLowerCase() === segment.toLowerCase()) continue;
    // Avoid repeating if district was already added as city earlier
    if (deduped.some((existing) => existing.toLowerCase() === segment.toLowerCase())) continue;
    deduped.push(segment);
  }
  return deduped.join(', ');
}
