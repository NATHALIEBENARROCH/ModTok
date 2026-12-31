import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { t } from '../i18n';

/** Saved on its own so pieces still save on a database without the price_currency column. */
async function savePriceCurrency(id: string, currency: string): Promise<any | null> {
  const { data, error } = await supabase
    .from('closet_items')
    .update({ price_currency: currency })
    .eq('id', id)
    .select()
    .single();
  if (error) console.warn('Could not save the price currency:', error.message);
  return data ?? null;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ClothingItem {
  id: string;
  name: string;
  category: string;
  brand?: string;
  color?: string;
  size?: string;
  season?: string;
  occasions?: string[];
  price?: number;
  priceCurrency?: string | null; // currency of `price`; empty on pieces saved before Dec 30, 2026
  image?: string;       // local URI (before upload) or remote URL
  image_url?: string;   // persisted Supabase Storage URL
  wornImage?: string | null; // optional photo of the owner wearing it
  tags: string[];
  isFavorite: boolean;
  forSale?: boolean;
  salePrice?: number;
  listingType?: 'sale' | 'rent';
  notes?: string;
  addedDate: string;
  source?: 'email' | 'modtok' | null; // added by itself from an order email or a ModTok purchase
}

export interface Outfit {
  id: string;
  name: string;
  items: ClothingItem[];
  item_ids?: string[];
  occasion?: string;
  season?: string;
  createdDate: string;
  isShared: boolean;
  likes: number;
}

interface ClosetContextType {
  items: ClothingItem[];
  outfits: Outfit[];
  loading: boolean;
  /** Quietly loads pieces that were added while the app was open or in the background. */
  refresh: () => Promise<void>;
  addItem: (item: Omit<ClothingItem, 'id' | 'addedDate'>) => Promise<ClothingItem | null>;
  updateItem: (id: string, changes: Partial<Omit<ClothingItem, 'id' | 'addedDate'>>) => Promise<ClothingItem | null>;
  removeItem: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  addOutfit: (outfit: Omit<Outfit, 'id' | 'createdDate' | 'likes'>) => Promise<void>;
  removeOutfit: (id: string) => Promise<void>;
  getItemsByCategory: (category: string) => ClothingItem[];
  getFavoriteItems: () => ClothingItem[];
  getItemsForSale: () => ClothingItem[];
  searchItems: (query: string) => ClothingItem[];
  totalItems: number;
  totalOutfits: number;
}

// ─── Context ─────────────────────────────────────────────────────────────────

const ClosetContext = createContext<ClosetContextType | undefined>(undefined);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function rowToItem(row: any): ClothingItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? 'Other',
    brand: row.brand,
    color: row.color,
    size: row.size,
    season: row.season,
    occasions: row.occasions ?? [],
    price: row.price,
    priceCurrency: row.price_currency ?? null,
    image: row.image_url,
    image_url: row.image_url,
    wornImage: row.worn_image_url ?? null,
    tags: row.tags ?? [],
    isFavorite: row.is_favorite ?? false,
    forSale: row.for_sale ?? false,
    salePrice: row.sale_price,
    listingType: row.listing_type === 'rent' ? 'rent' : row.listing_type === 'sale' ? 'sale' : undefined,
    notes: row.notes,
    addedDate: row.added_date ?? row.created_at?.split('T')[0] ?? '',
    source: row.source ?? null,
  };
}

function rowToOutfit(row: any, allItems: ClothingItem[]): Outfit {
  const itemIds: string[] = row.item_ids ?? [];
  const items = itemIds
    .map((id) => allItems.find((i) => i.id === id))
    .filter(Boolean) as ClothingItem[];
  return {
    id: row.id,
    name: row.name,
    items,
    item_ids: itemIds,
    occasion: row.occasion,
    season: row.season,
    createdDate: row.created_date ?? row.created_at?.split('T')[0] ?? '',
    isShared: row.is_shared ?? false,
    likes: row.likes ?? 0,
  };
}

// ─── Provider ────────────────────────────────────────────────────────────────

export function ClosetProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setItems([]);
          setOutfits([]);
          setLoading(false);
          return;
        }

        const [{ data: itemRows }, { data: outfitRows }] = await Promise.all([
          supabase
            .from('closet_items')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('outfits')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false }),
        ]);

        if (!active) return;

        const mappedItems = (itemRows ?? []).map(rowToItem);
        const mappedOutfits = (outfitRows ?? []).map((r) => rowToOutfit(r, mappedItems));

        setItems(mappedItems);
        setOutfits(mappedOutfits);
      } catch (err) {
        console.error('ClosetContext loadData error:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      loadData();
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const refresh = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) return;
    const { data, error } = await supabase
      .from('closet_items')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    if (!error && data) setItems(data.map(rowToItem));
  }, []);

  // Coming back to the app (for example from the "new pieces" alert) shows them right away.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh().catch(() => {});
    });
    return () => subscription.remove();
  }, [refresh]);

  // ── Items ────────────────────────────────────────────────────────────────────

  const addItem = useCallback(
    async (item: Omit<ClothingItem, 'id' | 'addedDate'>): Promise<ClothingItem | null> => {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error(t('You are signed out. Please sign in again.'));

      const { data, error } = await supabase
        .from('closet_items')
        .insert({
          user_id: user.id,
          name: item.name,
          category: item.category,
          brand: item.brand,
          color: item.color,
          size: item.size,
          season: item.season,
          occasions: item.occasions ?? [],
          price: item.price,
          image_url: item.image_url ?? item.image,
          tags: item.tags,
          is_favorite: item.isFavorite ?? false,
          for_sale: item.forSale ?? false,
          sale_price: item.salePrice,
          listing_type: item.listingType,
          notes: item.notes,
        })
        .select()
        .single();

      if (error) {
        console.error('addItem error:', error);
        // Shown to the person so the real reason is visible (e.g. a database rule).
        throw new Error(`Database: ${error.message}${error.details ? ` (${error.details})` : ''}${error.code ? ` [${error.code}]` : ''}`);
      }

      let newItem = rowToItem(data);
      // Saved separately so adding a piece still works before the worn-photo SQL has run.
      if (item.wornImage) {
        const { data: withPhoto, error: wornError } = await supabase
          .from('closet_items')
          .update({ worn_image_url: item.wornImage })
          .eq('id', newItem.id)
          .select()
          .single();
        if (wornError) console.warn('Could not save worn photo:', wornError.message);
        else if (withPhoto) newItem = rowToItem(withPhoto);
      }
      if (item.price && item.priceCurrency) {
        const withCurrency = await savePriceCurrency(newItem.id, item.priceCurrency);
        if (withCurrency) newItem = rowToItem(withCurrency);
      }
      setItems((prev) => [newItem, ...prev]);
      return newItem;
    },
    []
  );

  const updateItem = useCallback(
    async (
      id: string,
      changes: Partial<Omit<ClothingItem, 'id' | 'addedDate'>>,
    ): Promise<ClothingItem | null> => {
      const columnMap: Record<string, string> = {
        isFavorite: 'is_favorite',
        forSale: 'for_sale',
        salePrice: 'sale_price',
        listingType: 'listing_type',
        image: 'image_url',
        wornImage: 'worn_image_url',
      };
      const updatePayload: Record<string, unknown> = {};
      const { priceCurrency, ...columns } = changes;
      Object.entries(columns).forEach(([key, value]) => {
        if (value !== undefined) updatePayload[columnMap[key] ?? key] = value;
      });

      const { data, error } = await supabase
        .from('closet_items')
        .update(updatePayload)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('updateItem error:', error);
        return null;
      }

      const withCurrency = priceCurrency && priceCurrency !== data.price_currency
        ? await savePriceCurrency(id, priceCurrency)
        : null;
      const updatedItem = rowToItem(withCurrency ?? data);
      setItems((previous) => previous.map((existing) => existing.id === id ? updatedItem : existing));
      return updatedItem;
    },
    [],
  );

  const removeItem = useCallback(async (id: string) => {
    const { error } = await supabase.from('closet_items').delete().eq('id', id);
    if (!error) setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const toggleFavorite = useCallback(
    async (id: string) => {
      const item = items.find((i) => i.id === id);
      if (!item) return;
      const newVal = !item.isFavorite;
      const { error } = await supabase
        .from('closet_items')
        .update({ is_favorite: newVal })
        .eq('id', id);
      if (!error) {
        setItems((prev) =>
          prev.map((i) => (i.id === id ? { ...i, isFavorite: newVal } : i))
        );
      }
    },
    [items]
  );

  // ── Outfits ──────────────────────────────────────────────────────────────────

  const addOutfit = useCallback(
    async (outfit: Omit<Outfit, 'id' | 'createdDate' | 'likes'>) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const itemIds = outfit.items.map((i) => i.id);
      const { data, error } = await supabase
        .from('outfits')
        .insert({
          user_id: user.id,
          name: outfit.name,
          item_ids: itemIds,
          occasion: outfit.occasion,
          season: outfit.season,
          is_shared: outfit.isShared ?? false,
        })
        .select()
        .single();

      if (error) {
        console.error('addOutfit error:', error);
        return;
      }

      const newOutfit = rowToOutfit(data, items);
      setOutfits((prev) => [newOutfit, ...prev]);
    },
    [items]
  );

  const removeOutfit = useCallback(async (id: string) => {
    const { error } = await supabase.from('outfits').delete().eq('id', id);
    if (!error) setOutfits((prev) => prev.filter((o) => o.id !== id));
  }, []);

  // ── Selectors ────────────────────────────────────────────────────────────────

  const getItemsByCategory = useCallback(
    (category: string) =>
      category === 'All' ? items : items.filter((i) => i.category === category),
    [items]
  );

  const getFavoriteItems = useCallback(() => items.filter((i) => i.isFavorite), [items]);

  const getItemsForSale = useCallback(() => items.filter((i) => i.forSale), [items]);

  const searchItems = useCallback(
    (query: string) => {
      if (!query.trim()) return items;
      const q = query.toLowerCase();
      return items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          (i.color ?? '').toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          (i.brand ?? '').toLowerCase().includes(q) ||
          i.tags.some((t) => t.toLowerCase().includes(q))
      );
    },
    [items]
  );

  return (
    <ClosetContext.Provider
      value={{
        items,
        outfits,
        loading,
        refresh,
        addItem,
        updateItem,
        removeItem,
        toggleFavorite,
        addOutfit,
        removeOutfit,
        getItemsByCategory,
        getFavoriteItems,
        getItemsForSale,
        searchItems,
        totalItems: items.length,
        totalOutfits: outfits.length,
      }}
    >
      {children}
    </ClosetContext.Provider>
  );
}

export function useCloset() {
  const context = useContext(ClosetContext);
  if (!context) {
    throw new Error('useCloset must be used within a ClosetProvider');
  }
  return context;
}
