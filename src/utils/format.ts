import { colors } from '../theme';

export function formatPrice(value?: number | string | null): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0 ₫';
  return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
}

export function formatShortDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const CONDITION_MAP: Record<string, string> = {
  NEW: 'Mới 100%',
  LIKE_NEW: 'Như mới',
  GOOD: 'Tốt',
  FAIR: 'Khá',
  POOR: 'Cũ / Cần sửa',
};

export function conditionLabel(condition?: string | null): string {
  if (!condition) return 'Đã qua sử dụng';
  return CONDITION_MAP[condition.toUpperCase()] ?? condition;
}

const ORDER_STATUS_META: Record<
  string,
  { label: string; bg: string; text: string }
> = {
  AWAITING_PAYMENT: {
    label: 'Chờ thanh toán',
    bg: colors.warningBg,
    text: colors.warning,
  },
  PENDING: {
    label: 'Chờ xác nhận',
    bg: colors.warningBg,
    text: colors.warning,
  },
  CONFIRMED: {
    label: 'Đã xác nhận',
    bg: colors.cyanBg,
    text: colors.cyan,
  },
  SHIPPING: {
    label: 'Đang giao hàng',
    bg: colors.lavenderBg,
    text: colors.lavenderText,
  },
  DELIVERED: {
    label: 'Đã giao',
    bg: colors.sageBg,
    text: colors.sageText,
  },
  COMPLETED: {
    label: 'Hoàn thành',
    bg: colors.successBg,
    text: colors.success,
  },
  CANCELLED: {
    label: 'Đã hủy',
    bg: colors.dangerBg,
    text: colors.danger,
  },
};

export function orderStatusMeta(status?: string | null) {
  if (!status) {
    return { label: 'Không rõ', bg: colors.surfaceMuted, text: colors.muted };
  }
  return (
    ORDER_STATUS_META[status.toUpperCase()] ?? {
      label: status,
      bg: colors.surfaceMuted,
      text: colors.inkSoft,
    }
  );
}

export interface PcSlotConfig {
  slug: string;
  label: string;
  shortLabel: string;
  hint: string;
  icon: string;
}

export const PC_SLOTS: PcSlotConfig[] = [
  { slug: 'cpu', label: 'CPU (Bộ vi xử lý)', shortLabel: 'CPU', hint: 'Intel / AMD', icon: 'hardware-chip-outline' },
  { slug: 'mainboard', label: 'Mainboard (Bo mạch chủ)', shortLabel: 'Main', hint: 'Khớp Socket CPU & RAM', icon: 'grid-outline' },
  { slug: 'ram', label: 'RAM (Bộ nhớ trong)', shortLabel: 'RAM', hint: 'DDR4 / DDR5', icon: 'albums-outline' },
  { slug: 'vga', label: 'VGA (Card đồ họa)', shortLabel: 'VGA', hint: 'Card màn hình rời', icon: 'desktop-outline' },
  { slug: 'storage', label: 'Ổ cứng (SSD / HDD)', shortLabel: 'SSD', hint: 'NVMe / SATA', icon: 'save-outline' },
  { slug: 'psu', label: 'Nguồn máy tính (PSU)', shortLabel: 'Nguồn', hint: 'Đủ công suất tải', icon: 'flash-outline' },
  { slug: 'case-vo-may-tinh', label: 'Vỏ máy tính (Case)', shortLabel: 'Case', hint: 'Form Factor & độ dài VGA', icon: 'cube-outline' },
  { slug: 'tan-nhiet-cpu', label: 'Tản nhiệt CPU', shortLabel: 'Tản nhiệt', hint: 'Khí / Nước AIO', icon: 'snow-outline' },
];

export function resolvePcBuilderSlot(categorySlug?: string | null): string | null {
  if (!categorySlug) return null;
  const slug = categorySlug.toLowerCase();
  if (slug === 'cpu' || slug.includes('cpu') || slug.includes('vi-xu-ly')) return 'cpu';
  if (slug === 'mainboard' || slug.includes('main')) return 'mainboard';
  if (slug === 'ram' || slug.includes('bo-nho')) return 'ram';
  if (slug === 'vga' || slug.includes('vga') || slug.includes('gpu') || slug.includes('card')) return 'vga';
  if (slug === 'storage' || slug.includes('ssd') || slug.includes('hdd') || slug.includes('o-cung')) return 'storage';
  if (slug === 'psu' || slug.includes('nguon')) return 'psu';
  if (slug.includes('case') || slug.includes('vo-may')) return 'case-vo-may-tinh';
  if (slug.includes('tan-nhiet') || slug.includes('cooler')) return 'tan-nhiet-cpu';
  return null;
}

export function extractErrorMessage(err: unknown, fallback = 'Đã xảy ra lỗi. Vui lòng thử lại.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const anyErr = err as {
      response?: { data?: { message?: string } };
      message?: string;
    };
    if (anyErr.response?.data?.message) return anyErr.response.data.message;
    if (anyErr.message) {
      if (anyErr.message.includes('Network Error')) {
        return 'Không kết nối được tới máy chủ Backend. Hãy kiểm tra Wi-Fi hoặc đổi địa chỉ API trong phần Cài đặt máy chủ.';
      }
      return anyErr.message;
    }
  }
  return fallback;
}
