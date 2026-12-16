import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { t } from '../i18n';

export interface Outfit {
  id: string;
  name: string;
  occasion_id: string | null;
  item_ids: string[];
  look_image_url: string | null;
  created_at: string;
  /** True when a stylist made this outfit for you. */
  from_stylist?: boolean;
}

export interface Occasion {
  id: string;
  name: string;
  created_at: string;
}

export interface SocialPost {
  id: string;
  user_id: string;
  outfit_id: string | null;
  caption: string;
  likes_count: number;
  comments_count: number;
  created_at: string;
  username?: string;
  avatar_url?: string;
}

export interface ShareStory {
  id: string;
  user_id: string;
  outfit_id: string | null;
  caption: string;
  image_urls: string[];
  tagged_item_id: string | null;
  tagged_listing_id?: string | null;
  tagged_item_name: string | null;
  tagged_item_price: number | null;
  created_at: string;
  expires_at: string;
}

interface OutfitContextType {
  occasions: Occasion[];
  outfits: Outfit[];
  socialPosts: SocialPost[];
  shareStories: ShareStory[];
  categories: string[];
  loading: boolean;
  addOccasion: (name: string) => Promise<void>;
  renameOccasion: (id: string, name: string) => Promise<void>;
  deleteOccasion: (id: string) => Promise<void>;
  saveOutfit: (outfit: Omit<Outfit, 'id' | 'created_at'>) => Promise<Outfit>;
  updateOutfit: (
    id: string,
    changes: Partial<Pick<Outfit, 'name' | 'occasion_id' | 'item_ids' | 'look_image_url'>>,
  ) => Promise<void>;
  deleteOutfit: (id: string) => Promise<void>;
  addOutfit: (outfit: any) => Promise<void>;
  sharePost: (captionOrPost: any, outfitId?: string | null) => Promise<void>;
  toggleLike: (postId: string) => Promise<void>;
  loadOccasions: () => Promise<void>;
  loadOutfits: () => Promise<void>;
  loadSocialPosts: () => Promise<void>;
  loadShareStories: () => Promise<void>;
  createShareStory: (story: Omit<ShareStory, 'id' | 'user_id' | 'created_at' | 'expires_at'>) => Promise<ShareStory | null>;
}

const OutfitContext = createContext<OutfitContextType | undefined>(undefined);

async function getCurrentUserId(): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export const OutfitProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [occasions, setOccasions] = useState<Occasion[]>([]);
  const occasionsRef = useRef<Occasion[]>([]);
  occasionsRef.current = occasions;
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [socialPosts, setSocialPosts] = useState<SocialPost[]>([]);
  const [shareStories, setShareStories] = useState<ShareStory[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOccasions = useCallback(async () => {
    const userId = await getCurrentUserId();
    if (!userId) {
      setOccasions([]);
      return;
    }
    const { data, error } = await supabase
      .from('occasions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (error) {
      console.warn('Could not load occasions:', error.message);
      setOccasions([]);
      return;
    }
    setOccasions((data ?? []) as Occasion[]);
  }, []);

  const loadOutfits = useCallback(async () => {
    const userId = await getCurrentUserId();
    if (!userId) {
      setOutfits([]);
      return;
    }
    const { data, error } = await supabase
      .from('outfits')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      console.warn('Could not load outfits:', error.message);
      setOutfits([]);
      return;
    }
    setOutfits(
      (data ?? []).map((row: any) => ({
        id: row.id,
        name: row.name,
        occasion_id: row.occasion_id ?? null,
        item_ids: row.item_ids ?? [],
        look_image_url: row.look_image_url ?? null,
        created_at: row.created_at,
        from_stylist: Boolean(row.created_by && row.created_by !== row.user_id),
      }))
    );
  }, []);

  const loadSocialPosts = useCallback(async () => {
    const userId = await getCurrentUserId();
    if (!userId) {
      setSocialPosts([]);
      return;
    }
    const { data, error } = await supabase
      .from('social_posts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      console.warn('Could not load social posts:', error.message);
      setSocialPosts([]);
      return;
    }
    setSocialPosts((data ?? []) as SocialPost[]);
  }, []);

  const loadShareStories = useCallback(async () => {
    const userId = await getCurrentUserId();
    const [{ data, error }, { data: blockedRows }] = await Promise.all([
      supabase
        .from('share_stories')
        .select('*')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
      userId
        ? supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId)
        : Promise.resolve({ data: [] as { blocked_id: string }[] }),
    ]);
    if (error) {
      console.warn('Could not load share stories:', error.message);
      setShareStories([]);
      return;
    }
    const blocked = new Set((blockedRows ?? []).map((row: any) => row.blocked_id));
    setShareStories(((data ?? []) as ShareStory[]).filter((story) => !blocked.has(story.user_id)));
  }, []);

  const reloadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadOccasions(), loadOutfits(), loadSocialPosts(), loadShareStories()]);
    setLoading(false);
  }, [loadOccasions, loadOutfits, loadSocialPosts, loadShareStories]);

  useEffect(() => {
    void reloadAll();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      void reloadAll();
    });
    return () => subscription.unsubscribe();
  }, [reloadAll]);

  const addOccasion = useCallback(async (name: string) => {
    const userId = await getCurrentUserId();
    if (!userId) return;
    // The same word (any capitals) is never added twice.
    const wanted = name.trim().toLowerCase();
    if (!wanted || occasionsRef.current.some((occasion) => occasion.name.trim().toLowerCase() === wanted)) return;
    const { data, error } = await supabase
      .from('occasions')
      .insert({ user_id: userId, name })
      .select()
      .single();
    if (error) throw error;
    if (data) setOccasions((previous) => [...previous, data as Occasion]);
  }, []);

  const renameOccasion = useCallback(async (id: string, name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const { data, error } = await supabase
      .from('occasions')
      .update({ name: trimmedName })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    if (data) setOccasions((previous) => previous.map((occasion) => occasion.id === id ? data as Occasion : occasion));
  }, []);

  const deleteOccasion = useCallback(async (id: string) => {
    const { error } = await supabase.from('occasions').delete().eq('id', id);
    if (error) throw error;
    setOccasions((previous) => previous.filter((occasion) => occasion.id !== id));
  }, []);

  const saveOutfit = useCallback(async (outfit: Omit<Outfit, 'id' | 'created_at'>): Promise<Outfit> => {
    const userId = await getCurrentUserId();
    if (!userId) throw new Error(t('You need to sign in before saving an outfit.'));

    // The base outfit must always save, even if a newer optional photo column
    // has not yet been added to an older database.
    const payload: Record<string, unknown> = {
      user_id: userId,
      name: outfit.name,
      item_ids: outfit.item_ids,
      occasion_id: outfit.occasion_id,
    };
    if (outfit.look_image_url) payload.look_image_url = outfit.look_image_url;

    const { data, error } = await supabase
      .from('outfits')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;

    const saved: Outfit = {
      id: data.id,
      name: data.name,
      occasion_id: data.occasion_id ?? null,
      item_ids: data.item_ids ?? [],
      look_image_url: data.look_image_url ?? null,
      created_at: data.created_at,
    };
    setOutfits((previous) => [saved, ...previous]);
    return saved;
  }, []);

  const updateOutfit = useCallback(async (
    id: string,
    changes: Partial<Pick<Outfit, 'name' | 'occasion_id' | 'item_ids' | 'look_image_url'>>,
  ) => {
    const userId = await getCurrentUserId();
    if (!userId) throw new Error(t('You need to sign in before editing a saved outfit.'));

    const payload: Record<string, unknown> = {};
    if (changes.name !== undefined) payload.name = changes.name.trim();
    if (changes.occasion_id !== undefined) payload.occasion_id = changes.occasion_id;
    if (changes.item_ids !== undefined) payload.item_ids = changes.item_ids;
    if (changes.look_image_url !== undefined) payload.look_image_url = changes.look_image_url;

    const { data, error } = await supabase
      .from('outfits')
      .update(payload)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;

    if (data) {
      const saved = data as Outfit;
      setOutfits((previous) => previous.map((outfit) =>
        outfit.id === id
          ? {
              id: saved.id,
              name: saved.name,
              occasion_id: saved.occasion_id ?? null,
              item_ids: saved.item_ids ?? [],
              look_image_url: saved.look_image_url ?? null,
              created_at: saved.created_at,
            }
          : outfit,
      ));
    }
  }, []);

  const deleteOutfit = useCallback(async (id: string) => {
    const { error } = await supabase.from('outfits').delete().eq('id', id);
    if (error) throw error;
    setOutfits((previous) => previous.filter((outfit) => outfit.id !== id));
  }, []);

  const addOutfit = useCallback(async (outfit: any) => {
    const userId = await getCurrentUserId();
    if (!userId) return;
    const { data, error } = await supabase
      .from('outfits')
      .insert({
        user_id: userId,
        name: outfit.name || 'Untitled Outfit',
        item_ids: (outfit.items ?? []).map((item: any) => item.id),
        occasion: outfit.occasion ?? outfit.outfitCategory ?? null,
        season: outfit.season ?? null,
        is_shared: outfit.isShared ?? false,
        look_image_url: outfit.look_image_url ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    if (data) {
      setOutfits((previous) => [
        {
          id: data.id,
          name: data.name,
          occasion_id: data.occasion_id ?? null,
          item_ids: data.item_ids ?? [],
          look_image_url: data.look_image_url ?? null,
          created_at: data.created_at,
        },
        ...previous,
      ]);
    }
  }, []);

  const sharePost = useCallback(async (captionOrPost: any, outfitId?: string | null) => {
    const userId = await getCurrentUserId();
    if (!userId) return;
    const isObject = typeof captionOrPost === 'object' && captionOrPost !== null;
    const { data, error } = await supabase
      .from('social_posts')
      .insert({
        user_id: userId,
        outfit_id: isObject ? captionOrPost.outfit?.id ?? null : outfitId ?? null,
        caption: isObject ? captionOrPost.caption ?? '' : captionOrPost,
        likes_count: 0,
        comments_count: 0,
      })
      .select()
      .single();
    if (error) throw error;
    if (data) setSocialPosts((previous) => [data as SocialPost, ...previous]);
  }, []);

  const createShareStory = useCallback(async (
    story: Omit<ShareStory, 'id' | 'user_id' | 'created_at' | 'expires_at'>,
  ): Promise<ShareStory | null> => {
    const userId = await getCurrentUserId();
    if (!userId) return null;
    const { data, error } = await supabase
      .from('share_stories')
      .insert({
        user_id: userId,
        outfit_id: story.outfit_id,
        caption: story.caption,
        image_urls: story.image_urls,
        tagged_item_id: story.tagged_item_id,
        tagged_listing_id: story.tagged_listing_id ?? null,
        tagged_item_name: story.tagged_item_name,
        tagged_item_price: story.tagged_item_price,
      })
      .select()
      .single();
    if (error) throw error;
    if (!data) return null;
    const created = data as ShareStory;
    setShareStories((previous) => [created, ...previous]);
    return created;
  }, []);

  const toggleLike = useCallback(async (postId: string) => {
    setSocialPosts((previous) =>
      previous.map((post) =>
        post.id === postId
          ? { ...post, likes_count: (post.likes_count ?? 0) + 1 }
          : post
      )
    );
  }, []);

  const value = useMemo<OutfitContextType>(() => ({
    occasions,
    outfits,
    socialPosts,
    shareStories,
    categories: occasions.map((occasion) => occasion.name),
    loading,
    addOccasion,
    renameOccasion,
    deleteOccasion,
    saveOutfit,
    updateOutfit,
    deleteOutfit,
    addOutfit,
    sharePost,
    toggleLike,
    loadOccasions,
    loadOutfits,
    loadSocialPosts,
    loadShareStories,
    createShareStory,
  }), [
    occasions,
    outfits,
    socialPosts,
    shareStories,
    loading,
    addOccasion,
    renameOccasion,
    deleteOccasion,
    saveOutfit,
    updateOutfit,
    deleteOutfit,
    addOutfit,
    sharePost,
    toggleLike,
    loadOccasions,
    loadOutfits,
    loadSocialPosts,
    loadShareStories,
    createShareStory,
  ]);

  return <OutfitContext.Provider value={value}>{children}</OutfitContext.Provider>;
};

export const useOutfit = () => {
  const context = useContext(OutfitContext);
  if (!context) throw new Error('useOutfit must be used within OutfitProvider');
  return context;
};

// Kept as an alias for StyleScreen and ShareScreen.
export const useOutfits = useOutfit;
