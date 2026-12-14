import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CLOTHING_CATEGORIES, DEFAULT_HIDDEN_CATEGORIES, MENSWEAR_HIDDEN_CATEGORIES } from '../data/categories';
import { useSocial } from './SocialContext';
import { useCloset } from './ClosetContext';

// Each person chooses which closet categories they see (a man can hide Dresses and Skirts)
// and can add their own (Ties, Swimwear, Hats...). Saved on the phone, per account.

type Prefs = { hidden: string[]; custom: string[] };

interface CategoryContextType {
  /** Every category, built-in and custom, in order. */
  allCategories: string[];
  /** Categories the person has not hidden. Used by the Sort tab and the add/edit pickers. */
  visibleCategories: string[];
  customCategories: string[];
  isHidden: (category: string) => boolean;
  setHidden: (category: string, hidden: boolean) => void;
  addCustom: (name: string) => string | null;
  removeCustom: (name: string) => void;
  applyPreset: (preset: 'women' | 'men' | 'all') => void;
  /** Categories that have pieces in the closet, even ones not in the list (older or custom). */
  categoriesWithItems: string[];
}

const defaultPrefs: Prefs = { hidden: DEFAULT_HIDDEN_CATEGORIES, custom: [] };

const CategoryContext = createContext<CategoryContextType>({
  allCategories: CLOTHING_CATEGORIES,
  visibleCategories: CLOTHING_CATEGORIES,
  customCategories: [],
  isHidden: () => false,
  setHidden: () => {},
  addCustom: () => null,
  removeCustom: () => {},
  applyPreset: () => {},
  categoriesWithItems: [],
});

const prefsKey = (userId: string) => `modtok.categories.${userId}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function CategoryProvider({ children }: { children: React.ReactNode }) {
  const { myUserId } = useSocial();
  const { items } = useCloset();
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);

  useEffect(() => {
    if (!myUserId) return;
    AsyncStorage.getItem(prefsKey(myUserId)).then((saved) => {
      if (!saved) {
        setPrefs(defaultPrefs);
        return;
      }
      try {
        const parsed = JSON.parse(saved);
        setPrefs({
          hidden: Array.isArray(parsed.hidden) ? parsed.hidden : defaultPrefs.hidden,
          custom: Array.isArray(parsed.custom) ? parsed.custom : [],
        });
      } catch {
        setPrefs(defaultPrefs);
      }
    });
  }, [myUserId]);

  const save = useCallback((next: Prefs) => {
    setPrefs(next);
    if (myUserId) void AsyncStorage.setItem(prefsKey(myUserId), JSON.stringify(next));
  }, [myUserId]);

  const allCategories = useMemo(() => [...CLOTHING_CATEGORIES, ...prefs.custom], [prefs.custom]);
  const isHidden = useCallback((category: string) => prefs.hidden.some((h) => same(h, category)), [prefs.hidden]);
  const visibleCategories = useMemo(() => allCategories.filter((c) => !isHidden(c)), [allCategories, isHidden]);

  const categoriesWithItems = useMemo(() => {
    const seen: string[] = [];
    items.forEach((item) => {
      const name = (item.category ?? '').trim();
      if (name && !seen.some((s) => same(s, name))) seen.push(name);
    });
    return seen;
  }, [items]);

  const setHidden = useCallback((category: string, hidden: boolean) => {
    const rest = prefs.hidden.filter((h) => !same(h, category));
    save({ ...prefs, hidden: hidden ? [...rest, category] : rest });
  }, [prefs, save]);

  const addCustom = useCallback((raw: string) => {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name) return null;
    const pretty = name.charAt(0).toUpperCase() + name.slice(1);
    const existing = allCategories.find((c) => same(c, pretty));
    if (existing) {
      // Already there: just make sure it shows.
      save({ ...prefs, hidden: prefs.hidden.filter((h) => !same(h, existing)) });
      return existing;
    }
    save({ hidden: prefs.hidden.filter((h) => !same(h, pretty)), custom: [...prefs.custom, pretty] });
    return pretty;
  }, [allCategories, prefs, save]);

  const removeCustom = useCallback((name: string) => {
    save({ hidden: prefs.hidden.filter((h) => !same(h, name)), custom: prefs.custom.filter((c) => !same(c, name)) });
  }, [prefs, save]);

  const applyPreset = useCallback((preset: 'women' | 'men' | 'all') => {
    const hidden = preset === 'men' ? MENSWEAR_HIDDEN_CATEGORIES : preset === 'women' ? DEFAULT_HIDDEN_CATEGORIES : [];
    save({ ...prefs, hidden });
  }, [prefs, save]);

  const value = useMemo(() => ({
    allCategories,
    visibleCategories,
    customCategories: prefs.custom,
    isHidden,
    setHidden,
    addCustom,
    removeCustom,
    applyPreset,
    categoriesWithItems,
  }), [allCategories, visibleCategories, prefs.custom, isHidden, setHidden, addCustom, removeCustom, applyPreset, categoriesWithItems]);

  return <CategoryContext.Provider value={value}>{children}</CategoryContext.Provider>;
}

export function useCategories() {
  return useContext(CategoryContext);
}

/** The list for a "choose category" picker: visible ones, plus any already picked so they never vanish. */
export function pickerCategories(visible: string[], selected: string[]) {
  const extra = selected.filter((s) => s && !visible.some((v) => same(v, s)));
  return [...visible, ...extra];
}
