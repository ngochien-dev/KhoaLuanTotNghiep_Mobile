import axios from 'axios';

// API đơn vị hành chính 2 cấp Việt Nam (đồng bộ cùng nguồn với bản Web)
const ADDRESS_API_V2_BASE_URL = 'https://provinces.open-api.vn/api/v2';

export interface VnWard {
  code: number;
  name: string;
  province_code?: number;
}

export interface VnProvince {
  code: number;
  name: string;
  wards?: VnWard[];
}

export async function fetchVnProvinces(): Promise<VnProvince[]> {
  const res = await axios.get<VnProvince[]>(`${ADDRESS_API_V2_BASE_URL}/p/`, {
    timeout: 15000,
  });
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchVnProvinceWards(provinceCode: number): Promise<VnWard[]> {
  const res = await axios.get<VnProvince>(
    `${ADDRESS_API_V2_BASE_URL}/p/${provinceCode}/?depth=2`,
    { timeout: 15000 },
  );
  return Array.isArray(res.data?.wards) ? res.data.wards : [];
}

// Bỏ dấu tiếng Việt để tìm nhanh Tỉnh/Thành & Phường/Xã không cần gõ dấu
export function normalizeVi(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}
