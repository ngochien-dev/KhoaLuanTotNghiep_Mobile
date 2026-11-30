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
}

const BUILDER_STORAGE_KEY = 'techmarket_mobile_pc_builder_draft';

interface PcBuilderState {
  parts: Record<string, SelectedPcPart>;
  budget: string;
  activeSavedId: string | null;
  hydrate: () => Promise<void>;
  setPart: (slot: string, part: SelectedPcPart) => Promise<void>;
  removePart: (slot: string) => Promise<void>;
  setBudget: (budget: string) => Promise<void>;
  setPartsMap: (parts: Record<string, SelectedPcPart>, budget?: string | null, savedId?: string | null) => Promise<void>;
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
    // Ignore storage error
  }
}

export const usePcBuilderStore = create<PcBuilderState>((set, get) => ({
  parts: {},
  budget: '',
  activeSavedId: null,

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
      // Ignore
    }
  },

  setPart: async (slot, part) => {
    const nextParts = { ...get().parts, [slot]: part };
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

  setPartsMap: async (parts, budget, savedId = null) => {
    const nextBudget = budget ?? get().budget;
    set({ parts, budget: nextBudget, activeSavedId: savedId });
    await saveDraft(parts, nextBudget);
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
      };
      count++;
    }
    if (count > 0) {
      const nextBudget = budget && budget > 0 ? String(Math.round(budget)) : get().budget;
      set({ parts: nextParts, budget: nextBudget, activeSavedId: null });
      await saveDraft(nextParts, nextBudget);
    }
    return count;
  },

  clearAll: async () => {
    set({ parts: {}, budget: '', activeSavedId: null });
    await saveDraft({}, '');
  },
}));
