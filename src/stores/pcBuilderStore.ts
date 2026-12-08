import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { resolvePcBuilderSlot } from '../utils/format';

export interface SelectedPcPart {
  id: string;
  title: string;
  price: number;
  primaryImageUrl?: string | null;
  categoryName?: string | null;
  categorySlug: string;
  itemCondition?: string | null;
  city?: string | null;
  sellerName?: string | null;
  specifications?: Record<string, unknown>;
  /** Số lượng tồn kho của tin đăng để giới hạn bộ chọn số lượng */
  quantity?: number;
  /** Số lượng người dùng muốn mua cho khe này (mặc định 1) */
  buildQuantity?: number;
}

const BUILDER_STORAGE_KEY = 'techmarket_mobile_pc_builder_draft';

// Trả về số lượng hợp lệ cho từng linh kiện đã chọn (tối thiểu 1, không vượt tồn kho)
export function getPartQuantity(part?: SelectedPcPart | null): number {
  if (!part) return 1;
  const maxStock = typeof part.quantity === 'number' && part.quantity > 0 ? part.quantity : 99;
  const raw = typeof part.buildQuantity === 'number' && part.buildQuantity > 0 ? Math.floor(part.buildQuantity) : 1;
  return Math.min(Math.max(1, raw), maxStock);
}

interface PcBuilderState {
  parts: Record<string, SelectedPcPart>;
  budget: string;
  hydrate: () => Promise<void>;
  setPart: (slot: string, part: SelectedPcPart) => Promise<void>;
  setPartQuantity: (slot: string, quantity: number) => Promise<void>;
  removePart: (slot: string) => Promise<void>;
  setBudget: (budget: string) => Promise<void>;
  importFromAiItems: (
    items: Array<{
      category: string;
      categoryLabel: string;
      listing: {
        id: string;
        title: string;
        price: number;
        primaryImageUrl?: string | null;
        itemCondition?: string;
        city?: string | null;
        sellerName?: string;
      };
    }>,
    budget?: number | null,
  ) => Promise<number>;
  clearAll: () => Promise<void>;
}

async function saveDraft(parts: Record<string, SelectedPcPart>, budget: string) {
  try {
    await AsyncStorage.setItem(BUILDER_STORAGE_KEY, JSON.stringify({ parts, budget }));
  } catch {
    // Bỏ qua lỗi lưu bộ nhớ cục bộ
  }
}

export const usePcBuilderStore = create<PcBuilderState>((set, get) => ({
  parts: {},
  budget: '',

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(BUILDER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          parts?: Record<string, SelectedPcPart>;
          budget?: string;
        };
        set({
          parts: parsed.parts ?? {},
          budget: parsed.budget ?? '',
        });
      }
    } catch {
      // Bỏ qua dữ liệu hỏng
    }
  },

  setPart: async (slot, part) => {
    const normalized: SelectedPcPart = {
      ...part,
      buildQuantity: getPartQuantity({ ...part, buildQuantity: part.buildQuantity ?? 1 }),
    };
    const nextParts = { ...get().parts, [slot]: normalized };
    set({ parts: nextParts });
    await saveDraft(nextParts, get().budget);
  },

  setPartQuantity: async (slot, quantity) => {
    const current = get().parts[slot];
    if (!current) return;
    const maxStock = typeof current.quantity === 'number' && current.quantity > 0 ? current.quantity : 99;
    const clamped = Math.min(Math.max(1, Math.floor(quantity)), maxStock);
    const nextParts = {
      ...get().parts,
      [slot]: { ...current, buildQuantity: clamped },
    };
    set({ parts: nextParts });
    await saveDraft(nextParts, get().budget);
  },

  removePart: async (slot) => {
    const nextParts = { ...get().parts };
    delete nextParts[slot];
    set({ parts: nextParts });
    await saveDraft(nextParts, get().budget);
  },

  setBudget: async (budget) => {
    const clean = budget.replace(/[^\d]/g, '');
    set({ budget: clean });
    await saveDraft(get().parts, clean);
  },

  importFromAiItems: async (items, budget) => {
    const nextParts: Record<string, SelectedPcPart> = {};
    let count = 0;
    for (const item of items) {
      const slot = resolvePcBuilderSlot(item.category);
      if (!slot) continue;
      nextParts[slot] = {
        id: item.listing.id,
        title: item.listing.title,
        price: Number(item.listing.price || 0),
        primaryImageUrl: item.listing.primaryImageUrl,
        categoryName: item.categoryLabel,
        categorySlug: slot,
        itemCondition: item.listing.itemCondition,
        city: item.listing.city,
        sellerName: item.listing.sellerName,
        buildQuantity: 1,
      };
      count++;
    }
    const nextBudget = budget && budget > 0 ? String(Math.round(budget)) : get().budget;
    set({ parts: nextParts, budget: nextBudget });
    await saveDraft(nextParts, nextBudget);
    return count;
  },

  clearAll: async () => {
    set({ parts: {}, budget: '' });
    await saveDraft({}, '');
  },
}));
