import { create } from 'zustand';
import type { ListingSummary } from '../services/api';

const MAX_COMPARE = 3;

interface CompareState {
  items: ListingSummary[];
  addOrToggle: (item: ListingSummary) => { ok: boolean; action: 'added' | 'removed' | 'error'; message: string };
  remove: (listingId: string) => void;
  clear: () => void;
}

export const useCompareStore = create<CompareState>((set, get) => ({
  items: [],

  addOrToggle: (item) => {
    const current = get().items;
    if (current.some((x) => x.id === item.id)) {
      set({ items: current.filter((x) => x.id !== item.id) });
      return { ok: true, action: 'removed', message: 'Đã bỏ khỏi danh sách so sánh.' };
    }
    if (current.length >= MAX_COMPARE) {
      return {
        ok: false,
        action: 'error',
        message: `Chỉ có thể so sánh tối đa ${MAX_COMPARE} sản phẩm cùng lúc.`,
      };
    }
    const nextCat = item.category?.slug ?? item.categorySlug ?? item.category?.name ?? item.categoryName;
    if (current.length > 0 && nextCat) {
      const firstCat =
        current[0].category?.slug ??
        current[0].categorySlug ??
        current[0].category?.name ??
        current[0].categoryName;
      if (firstCat && firstCat !== nextCat) {
        return {
          ok: false,
          action: 'error',
          message: 'Vui lòng chọn các sản phẩm cùng danh mục để so sánh thông số chính xác.',
        };
      }
    }
    set({ items: [...current, item] });
    return { ok: true, action: 'added', message: 'Đã thêm vào danh sách so sánh!' };
  },

  remove: (listingId) => set({ items: get().items.filter((x) => x.id !== listingId) }),
  clear: () => set({ items: [] }),
}));
