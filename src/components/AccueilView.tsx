import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Calendar,
  Check,
  Eye,
  Film,
  Heart,
  Image as ImageIcon,
  MapPin,
  Megaphone,
  MessageSquare,
  Pencil,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType, toDateMs } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  OFFLINE_FEED_LIMIT,
  readOfflineFeedSnapshot,
  saveOfflineFeedSnapshot,
} from '../lib/offlineCache';
import { OfflineGateCard } from './OfflineGateCard';
import { DiscCertificationShowcase } from './DiscCertificationShowcase';
import { FanReviewsSection } from './FanReviewsSection';
import {
  ADMIN_DISPLAY_NAME,
  AD_FREE_PASS_PRICE_FCFA,
  MUSICAL_GENRES,
  WORLD_COUNTRIES,
  computeArtistRankingScore,
  formatZoneAmount,
  getPageDesignTheme,
  sanitizeId,
} from '../shared/pyramideLogic';
import type {
  AdCampaign,
  AnnouncementComment,
  ArtistPage,
  ArtistPost,
  ArtistStory,
  EventAnnouncement,
  MusicalWork,
  OrganizerPage,
  PostComment,
  StoryLikeRecord,
} from '../types/pyramide';

interface AccueilViewProps {
  onOpenAuth: () => void;
  onNavigateTab: (tab: 'accueil' | 'discotheque' | 'galerie' | 'pages' | 'compte' | 'admin') => void;
}

export const AccueilView: React.FC<AccueilViewProps> = ({ onOpenAuth, onNavigateTab }) => {
  const {
    firebaseUser,
    userProfile,
    follows,
    myArtistPages,
    myOrganizerPages,
    platformConfig,
    isSuperAdmin,
    recordFanInteraction,
    displayCurrency,
  } = useAuth();
  const isPreLaunch = platformConfig.preLaunchMode !== false;
  const isOnline = useOnlineStatus();

  const [selectedCountry, setSelectedCountry] = useState<string>('Tous les pays');
  const [selectedGenre, setSelectedGenre] = useState<string>('Tous');
  const [searchDraft, setSearchDraft] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [feedFilter, setFeedFilter] = useState<'all' | 'events' | 'posts'>('all');

  const [artists, setArtists] = useState<ArtistPage[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerPage[]>([]);
  const [worksList, setWorksList] = useState<MusicalWork[]>([]);
  const [announcements, setAnnouncements] = useState<EventAnnouncement[]>([]);
  const [followedPosts, setFollowedPosts] = useState<ArtistPost[]>([]);
  const [followedStories, setFollowedStories] = useState<ArtistStory[]>([]);
  const [activeAds, setActiveAds] = useState<AdCampaign[]>([]);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [openPostComments, setOpenPostComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentsByAnn, setCommentsByAnn] = useState<Record<string, AnnouncementComment[]>>({});
  const [openAnnComments, setOpenAnnComments] = useState<Record<string, boolean>>({});
  const [annCommentDrafts, setAnnCommentDrafts] = useState<Record<string, string>>({});
  const [likedFeedIds, setLikedFeedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('pyramide_liked_feed_v1');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const viewedFeedIdsRef = useRef<Set<string>>(new Set());
  const [shareNoticePostId, setShareNoticePostId] = useState<string | null>(null);
  const [confirmDeleteAnnId, setConfirmDeleteAnnId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [deletingFeedId, setDeletingFeedId] = useState<string | null>(null);
  const [editingPostComment, setEditingPostComment] = useState<{
    postId: string;
    commentId: string;
    content: string;
  } | null>(null);
  const [editingAnnComment, setEditingAnnComment] = useState<{
    annId: string;
    commentId: string;
    content: string;
  } | null>(null);
  const [savingCommentId, setSavingCommentId] = useState<string | null>(null);
  const [activeStory, setActiveStory] = useState<ArtistStory | null>(null);
  const [storyLikedByMe, setStoryLikedByMe] = useState<boolean>(false);
  const [storyLikeBusy, setStoryLikeBusy] = useState<boolean>(false);
  const [storyLikersOpen, setStoryLikersOpen] = useState<boolean>(false);
  const [storyLikers, setStoryLikers] = useState<StoryLikeRecord[]>([]);
  const [storyLikersLoading, setStoryLikersLoading] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);

  const hasAdFreePass = useMemo(() => {
    if (!userProfile?.adFreeUntil) return false;
    return Date.parse(userProfile.adFreeUntil) > Date.now();
  }, [userProfile?.adFreeUntil]);

  const followedArtistIds = useMemo(
    () => follows.filter((f) => f.pageType === 'artist').map((f) => f.pageId),
    [follows]
  );

  const artistsById = useMemo(() => {
    const map: Record<string, ArtistPage> = {};
    artists.forEach((a) => {
      map[a.id] = a;
    });
    return map;
  }, [artists]);

  const organizersById = useMemo(() => {
    const map: Record<string, OrganizerPage> = {};
    organizers.forEach((o) => {
      map[o.id] = o;
    });
    return map;
  }, [organizers]);

  const loadFeedAndCharts = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [artistsSnap, orgsSnap, worksSnap, annSnap] = await Promise.all([
        getDocs(
          isSuperAdmin
            ? query(collection(db, 'artistPages'), limit(100))
            : query(collection(db, 'artistPages'), where('eligibilityStatus', '==', 'approved'), limit(100))
        ),
        getDocs(
          isSuperAdmin
            ? query(collection(db, 'organizerPages'), limit(100))
            : query(collection(db, 'organizerPages'), where('eligibilityStatus', '==', 'approved'), limit(100))
        ).catch(() => null),
        getDocs(query(collection(db, 'works'), limit(60))),
        getDocs(query(collectionGroup(db, 'announcements'), limit(40))),
      ]);
      const artistMap = new Map<string, ArtistPage>();
      artistsSnap.docs.forEach((d) => artistMap.set(d.id, { ...(d.data() as ArtistPage), id: d.id }));
      myArtistPages.forEach((a) => artistMap.set(a.id, a));
      const allArtistsList = Array.from(artistMap.values());
      setArtists(allArtistsList);
      const orgMap = new Map<string, OrganizerPage>();
      if (orgsSnap) {
        orgsSnap.docs.forEach((d) => orgMap.set(d.id, { ...(d.data() as OrganizerPage), id: d.id }));
      }
      myOrganizerPages.forEach((o) => orgMap.set(o.id, o));
      setOrganizers(Array.from(orgMap.values()));
      const loadedWorks = worksSnap.docs.map((d) => ({ ...(d.data() as MusicalWork), id: d.id }));
      setWorksList(loadedWorks);

      const nowMs = Date.now();
      const validAnnouncements: EventAnnouncement[] = [];
      for (const d of annSnap.docs) {
        const data = d.data() as EventAnnouncement;
        const expMs = toDateMs(data.expiresAt);
        if (expMs > 0 && expMs <= nowMs) {
          if (firebaseUser && data.ownerId === firebaseUser.uid) {
            deleteDoc(d.ref).catch(() => {});
          }
        } else {
          validAnnouncements.push({ ...data, id: d.id });
        }
      }
      validAnnouncements.sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt));
      setAnnouncements(validAnnouncements);

      // Active 1-week partner campaigns under PY bLOOd banner
      const adsSnap = await getDocs(query(collection(db, 'ads'), where('active', '==', true), limit(15)));
      const validAds: AdCampaign[] = [];
      for (const d of adsSnap.docs) {
        const data = d.data() as AdCampaign;
        const expMs = toDateMs(data.expiresAt);
        if (expMs === 0 || expMs > nowMs) {
          validAds.push({ ...data, id: d.id });
        }
      }
      setActiveAds(validAds);

      const baseIds = [...followedArtistIds, ...myArtistPages.map((a) => a.id)];
      // Visitors also see approved artists' posts in the feed
      allArtistsList.slice(0, 12).forEach((a) => baseIds.push(a.id));
      const targetIds = Array.from(new Set(baseIds)).slice(0, 15);
      const followedOrOwnedSet = new Set([...followedArtistIds, ...myArtistPages.map((a) => a.id)]);

      if (firebaseUser && targetIds.length > 0) {
        const postBuckets: ArtistPost[] = [];
        const storyBuckets: ArtistStory[] = [];

        await Promise.all(
          targetIds.map(async (artistId) => {
            try {
              const pSnap = await getDocs(
                query(collection(db, 'artistPages', artistId, 'posts'), limit(10))
              );
              pSnap.docs.forEach((docItem) => {
                postBuckets.push({ ...(docItem.data() as ArtistPost), id: docItem.id });
              });

              if (followedOrOwnedSet.has(artistId) || isPreLaunch) {
                const sSnap = await getDocs(
                  query(collection(db, 'artistPages', artistId, 'stories'), limit(10))
                );
                sSnap.docs.forEach((docItem) => {
                  const st = docItem.data() as ArtistStory;
                  if (toDateMs(st.expiresAt) > nowMs) {
                    storyBuckets.push({ ...st, id: docItem.id });
                  }
                });
              }
            } catch {
              // Skip if artist relationship changed concurrently
            }
          })
        );

        postBuckets.sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt));
        setFollowedPosts(postBuckets);
        setFollowedStories(storyBuckets);
        void saveOfflineFeedSnapshot({
          posts: postBuckets,
          announcements: validAnnouncements,
          artists: allArtistsList,
          works: loadedWorks,
        });
      } else {
        setFollowedPosts([]);
        setFollowedStories([]);
        void saveOfflineFeedSnapshot({
          posts: [],
          announcements: validAnnouncements,
          artists: allArtistsList,
          works: loadedWorks,
        });
      }
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const snap = await readOfflineFeedSnapshot();
        if (snap) {
          setArtists(snap.artists);
          setWorksList(snap.works);
          setAnnouncements(snap.announcements);
          setFollowedPosts(snap.posts);
          setFollowedStories([]);
        }
        return;
      }
      handleFirestoreError(err, OperationType.LIST, 'accueil');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, followedArtistIds, myArtistPages, myOrganizerPages, isSuperAdmin, isPreLaunch]);

  useEffect(() => {
    if (!isOnline) {
      setFollowedStories([]);
      void readOfflineFeedSnapshot().then((snap) => {
        if (snap) {
          setArtists((prev) => (prev.length > 0 ? prev : snap.artists));
          setWorksList((prev) => (prev.length > 0 ? prev : snap.works));
          setAnnouncements((prev) => (prev.length > 0 ? prev : snap.announcements));
          setFollowedPosts((prev) => (prev.length > 0 ? prev : snap.posts));
        }
        setLoading(false);
      });
      return;
    }
    loadFeedAndCharts();
  }, [isOnline, loadFeedAndCharts]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const rankedArtists = useMemo(() => {
    return artists
      .filter((a) => selectedCountry === 'Tous les pays' || a.country === selectedCountry)
      .filter((a) => selectedGenre === 'Tous' || a.genre === selectedGenre)
      .filter(
        (a) =>
          !normalizedSearch ||
          a.stageName.toLowerCase().includes(normalizedSearch) ||
          a.genre.toLowerCase().includes(normalizedSearch) ||
          a.country.toLowerCase().includes(normalizedSearch)
      )
      .map((a) => ({
        ...a,
        score: computeArtistRankingScore(a),
      }))
      .sort((a, b) => b.score - a.score);
  }, [artists, selectedCountry, selectedGenre, normalizedSearch]);

  const filteredAnnouncements = useMemo(() => {
    if (feedFilter === 'posts') return [];
    return announcements.filter(
      (a) =>
        !normalizedSearch ||
        a.title.toLowerCase().includes(normalizedSearch) ||
        a.organizationName.toLowerCase().includes(normalizedSearch) ||
        a.location.toLowerCase().includes(normalizedSearch)
    );
  }, [announcements, feedFilter, normalizedSearch]);

  const filteredPosts = useMemo(() => {
    if (feedFilter === 'events') return [];
    return followedPosts.filter(
      (p) =>
        !normalizedSearch ||
        p.title.toLowerCase().includes(normalizedSearch) ||
        p.artistName.toLowerCase().includes(normalizedSearch) ||
        p.content.toLowerCase().includes(normalizedSearch)
    );
  }, [followedPosts, feedFilter, normalizedSearch]);

  // Record one unique view per post/announcement per browser session
  useEffect(() => {
    if (!firebaseUser) return;
    let storedSet = new Set<string>();
    try {
      const raw = sessionStorage.getItem('pyramide_viewed_feed_v1');
      if (raw) storedSet = new Set(JSON.parse(raw) as string[]);
    } catch {
      // ignore storage errors
    }

    const toMarkPosts: ArtistPost[] = [];
    const toMarkAnns: EventAnnouncement[] = [];

    filteredPosts.forEach((post) => {
      const key = `post:${post.artistId}:${post.id}`;
      if (!viewedFeedIdsRef.current.has(key) && !storedSet.has(key)) {
        viewedFeedIdsRef.current.add(key);
        storedSet.add(key);
        toMarkPosts.push(post);
      }
    });

    filteredAnnouncements.forEach((ann) => {
      const key = `ann:${ann.organizerId}:${ann.id}`;
      if (!viewedFeedIdsRef.current.has(key) && !storedSet.has(key)) {
        viewedFeedIdsRef.current.add(key);
        storedSet.add(key);
        toMarkAnns.push(ann);
      }
    });

    if (toMarkPosts.length === 0 && toMarkAnns.length === 0) return;

    try {
      sessionStorage.setItem('pyramide_viewed_feed_v1', JSON.stringify(Array.from(storedSet).slice(-300)));
    } catch {
      // ignore storage errors
    }

    toMarkPosts.forEach((post) => {
      updateDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id), {
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    });
    if (toMarkPosts.length > 0) {
      const viewedIds = new Set(toMarkPosts.map((p) => p.id));
      setFollowedPosts((prev) =>
        prev.map((p) => (viewedIds.has(p.id) ? { ...p, viewsCount: (p.viewsCount || 0) + 1 } : p))
      );
    }

    toMarkAnns.forEach((ann) => {
      updateDoc(doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id), {
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    });
    if (toMarkAnns.length > 0) {
      const viewedIds = new Set(toMarkAnns.map((a) => a.id));
      setAnnouncements((prev) =>
        prev.map((a) => (viewedIds.has(a.id) ? { ...a, viewsCount: (a.viewsCount || 0) + 1 } : a))
      );
    }
  }, [firebaseUser, filteredPosts, filteredAnnouncements]);

  const setLikedLocally = (key: string, liked: boolean) => {
    setLikedFeedIds((prev) => {
      const next = { ...prev };
      if (liked) next[key] = true;
      else delete next[key];
      try {
        localStorage.setItem('pyramide_liked_feed_v1', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const matchingWorks = useMemo(() => {
    if (!normalizedSearch) return [];
    return worksList.filter(
      (w) =>
        w.title.toLowerCase().includes(normalizedSearch) ||
        w.artistName.toLowerCase().includes(normalizedSearch) ||
        w.genre.toLowerCase().includes(normalizedSearch) ||
        w.productionName.toLowerCase().includes(normalizedSearch)
    );
  }, [worksList, normalizedSearch]);

  const handleToggleFollow = async (artist: ArtistPage) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch) || !userProfile) {
      onOpenAuth();
      return;
    }
    const uid = firebaseUser.uid;
    const isFollowing = followedArtistIds.includes(artist.id);
    const followRef = doc(db, 'users', uid, 'follows', artist.id);
    const fanRef = doc(db, 'artistPages', artist.id, 'fans', uid);
    const artistRef = doc(db, 'artistPages', artist.id);

    try {
      if (isFollowing) {
        await Promise.all([deleteDoc(followRef), deleteDoc(fanRef).catch(() => {})]);
        await updateDoc(artistRef, {
          followersCount: Math.max(0, artist.followersCount - 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        await Promise.all([
          setDoc(followRef, {
            uid,
            pageId: artist.id,
            pageType: 'artist',
            pageName: artist.stageName,
            createdAt: serverTimestamp(),
          }),
          setDoc(fanRef, {
            artistId: artist.id,
            fanUid: uid,
            fanName: userProfile.displayName,
            country: userProfile.country,
            createdAt: serverTimestamp(),
          }),
        ]);
        await updateDoc(artistRef, {
          followersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await loadFeedAndCharts();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/follows/${artist.id}`);
    }
  };

  const handleLikePost = async (post: ArtistPost) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) {
      onOpenAuth();
      return;
    }
    const likeKey = `post:${post.id}`;
    const alreadyLiked = Boolean(likedFeedIds[likeKey]);
    const currentLikes = Math.max(0, post.likesCount || 0);
    const delta = alreadyLiked ? (currentLikes > 0 ? -1 : 0) : 1;
    try {
      if (delta !== 0) {
        await updateDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id), {
          likesCount: increment(delta),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'artistPages', post.artistId), {
          likesCount: increment(delta),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setLikedLocally(likeKey, !alreadyLiked);
      setFollowedPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, likesCount: Math.max(0, (p.likesCount || 0) + delta) } : p
        )
      );
      if (!alreadyLiked) {
        await recordFanInteraction(post.artistId, 'likesCount');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${post.artistId}/posts/${post.id}`);
    }
  };

  const handleSharePost = async (post: ArtistPost) => {
    const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/#accueil` : '';
    const shareText = `${post.artistName} sur Pyramide — ${post.title}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, text: shareText, url: shareUrl });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`.trim());
      }
    } catch {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(`${shareText} ${shareUrl}`.trim());
        }
      } catch {
        // ignore clipboard errors
      }
    }
    setShareNoticePostId(post.id);
    setTimeout(() => setShareNoticePostId((cur) => (cur === post.id ? null : cur)), 2500);
    if (firebaseUser) {
      updateDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setFollowedPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p))
      );
      await recordFanInteraction(post.artistId, 'sharesCount');
    }
  };

  const loadComments = async (post: ArtistPost, forceOpen = false) => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    const isOpen = Boolean(openPostComments[post.id]);
    if (isOpen && !forceOpen) {
      setOpenPostComments((prev) => ({ ...prev, [post.id]: false }));
      return;
    }
    setOpenPostComments((prev) => ({ ...prev, [post.id]: true }));
    try {
      const cSnap = await getDocs(
        query(collection(db, 'artistPages', post.artistId, 'posts', post.id, 'comments'), limit(40))
      );
      const list = cSnap.docs
        .map((d) => ({ ...(d.data() as PostComment), id: d.id }))
        .sort((a, b) => toDateMs(a.createdAt) - toDateMs(b.createdAt));
      setCommentsByPost((prev) => ({ ...prev, [post.id]: list }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `artistPages/${post.artistId}/posts/${post.id}/comments`);
    }
  };

  const handleAddComment = async (post: ArtistPost) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch) || !userProfile) {
      onOpenAuth();
      return;
    }
    const text = (commentDrafts[post.id] || '').trim();
    if (!text) return;
    const commentId = sanitizeId(`cmt_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`);
    try {
      await setDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id, 'comments', commentId), {
        postId: post.id,
        artistId: post.artistId,
        authorUid: firebaseUser.uid,
        authorName: userProfile.displayName,
        content: text.slice(0, 600),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setFollowedPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p))
      );
      setCommentDrafts((prev) => ({ ...prev, [post.id]: '' }));
      await loadComments(post, true);
      await recordFanInteraction(post.artistId, 'commentsCount');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `artistPages/${post.artistId}/posts/${post.id}/comments/${commentId}`);
    }
  };

  const handleLikeAnnouncement = async (ann: EventAnnouncement) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) {
      onOpenAuth();
      return;
    }
    const likeKey = `ann:${ann.id}`;
    const alreadyLiked = Boolean(likedFeedIds[likeKey]);
    const currentLikes = Math.max(0, ann.likesCount || 0);
    const delta = alreadyLiked ? (currentLikes > 0 ? -1 : 0) : 1;
    try {
      if (delta !== 0) {
        await updateDoc(doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id), {
          likesCount: increment(delta),
          updatedAt: serverTimestamp(),
        });
      }
      setLikedLocally(likeKey, !alreadyLiked);
      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === ann.id ? { ...a, likesCount: Math.max(0, (a.likesCount || 0) + delta) } : a
        )
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `organizerPages/${ann.organizerId}/announcements/${ann.id}`
      );
    }
  };

  const handleShareAnnouncement = async (ann: EventAnnouncement) => {
    const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/#accueil` : '';
    const shareText = `${ann.organizationName} sur Pyramide — ${ann.title}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: ann.title, text: shareText, url: shareUrl });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`.trim());
      }
    } catch {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(`${shareText} ${shareUrl}`.trim());
        }
      } catch {
        // ignore clipboard errors
      }
    }
    setShareNoticePostId(`ann:${ann.id}`);
    setTimeout(
      () => setShareNoticePostId((cur) => (cur === `ann:${ann.id}` ? null : cur)),
      2500
    );
    if (firebaseUser) {
      updateDoc(doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === ann.id ? { ...a, sharesCount: (a.sharesCount || 0) + 1 } : a))
      );
    }
  };

  const loadAnnouncementComments = async (ann: EventAnnouncement, forceOpen = false) => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    const isOpen = Boolean(openAnnComments[ann.id]);
    if (isOpen && !forceOpen) {
      setOpenAnnComments((prev) => ({ ...prev, [ann.id]: false }));
      return;
    }
    setOpenAnnComments((prev) => ({ ...prev, [ann.id]: true }));
    try {
      const cSnap = await getDocs(
        query(
          collection(db, 'organizerPages', ann.organizerId, 'announcements', ann.id, 'comments'),
          limit(40)
        )
      );
      const list = cSnap.docs
        .map((d) => ({ ...(d.data() as AnnouncementComment), id: d.id }))
        .sort((a, b) => toDateMs(a.createdAt) - toDateMs(b.createdAt));
      setCommentsByAnn((prev) => ({ ...prev, [ann.id]: list }));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.LIST,
        `organizerPages/${ann.organizerId}/announcements/${ann.id}/comments`
      );
    }
  };

  const handleAddAnnouncementComment = async (ann: EventAnnouncement) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch) || !userProfile) {
      onOpenAuth();
      return;
    }
    const text = (annCommentDrafts[ann.id] || '').trim();
    if (!text) return;
    const commentId = sanitizeId(`acmt_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`);
    try {
      await setDoc(
        doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id, 'comments', commentId),
        {
          announcementId: ann.id,
          organizerId: ann.organizerId,
          authorUid: firebaseUser.uid,
          authorName: userProfile.displayName,
          content: text.slice(0, 600),
          createdAt: serverTimestamp(),
        }
      );
      await updateDoc(doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === ann.id ? { ...a, commentsCount: (a.commentsCount || 0) + 1 } : a))
      );
      setAnnCommentDrafts((prev) => ({ ...prev, [ann.id]: '' }));
      await loadAnnouncementComments(ann, true);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `organizerPages/${ann.organizerId}/announcements/${ann.id}/comments/${commentId}`
      );
    }
  };

  const handleDeletePost = async (post: ArtistPost) => {
    if (!firebaseUser) return;
    if (!isSuperAdmin && post.ownerId !== firebaseUser.uid) return;
    setDeletingFeedId(`post:${post.id}`);
    try {
      await deleteDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id));
      setFollowedPosts((prev) => prev.filter((p) => p.id !== post.id));
      setConfirmDeletePostId(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `artistPages/${post.artistId}/posts/${post.id}`
      );
    } finally {
      setDeletingFeedId(null);
    }
  };

  const handleDeleteAnnouncement = async (ann: EventAnnouncement) => {
    if (!firebaseUser) return;
    if (!isSuperAdmin && ann.ownerId !== firebaseUser.uid) return;
    setDeletingFeedId(`ann:${ann.id}`);
    try {
      await deleteDoc(doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id));
      setAnnouncements((prev) => prev.filter((a) => a.id !== ann.id));
      setConfirmDeleteAnnId(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `organizerPages/${ann.organizerId}/announcements/${ann.id}`
      );
    } finally {
      setDeletingFeedId(null);
    }
  };

  const handleDeletePostComment = async (post: ArtistPost, cmt: PostComment) => {
    if (!firebaseUser) return;
    if (!isSuperAdmin && cmt.authorUid !== firebaseUser.uid) return;
    setDeletingFeedId(`pcmt:${cmt.id}`);
    try {
      await deleteDoc(
        doc(db, 'artistPages', post.artistId, 'posts', post.id, 'comments', cmt.id)
      );
      if ((post.commentsCount || 0) > 0) {
        await updateDoc(doc(db, 'artistPages', post.artistId, 'posts', post.id), {
          commentsCount: increment(-1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: (prev[post.id] || []).filter((c) => c.id !== cmt.id),
      }));
      setFollowedPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 0) - 1) } : p
        )
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `artistPages/${post.artistId}/posts/${post.id}/comments/${cmt.id}`
      );
    } finally {
      setDeletingFeedId(null);
    }
  };

  const handleDeleteAnnComment = async (ann: EventAnnouncement, cmt: AnnouncementComment) => {
    if (!firebaseUser) return;
    if (!isSuperAdmin && cmt.authorUid !== firebaseUser.uid) return;
    setDeletingFeedId(`acmt:${cmt.id}`);
    try {
      await deleteDoc(
        doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id, 'comments', cmt.id)
      );
      if ((ann.commentsCount || 0) > 0) {
        await updateDoc(doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id), {
          commentsCount: increment(-1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setCommentsByAnn((prev) => ({
        ...prev,
        [ann.id]: (prev[ann.id] || []).filter((c) => c.id !== cmt.id),
      }));
      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === ann.id ? { ...a, commentsCount: Math.max(0, (a.commentsCount || 0) - 1) } : a
        )
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `organizerPages/${ann.organizerId}/announcements/${ann.id}/comments/${cmt.id}`
      );
    } finally {
      setDeletingFeedId(null);
    }
  };

  const handleDeleteStory = async (story: ArtistStory) => {
    if (!firebaseUser) return;
    if (!isSuperAdmin && story.ownerId !== firebaseUser.uid) return;
    setDeletingFeedId(`story:${story.id}`);
    try {
      await deleteDoc(doc(db, 'artistPages', story.artistId, 'stories', story.id));
      setFollowedStories((prev) => prev.filter((s) => s.id !== story.id));
      setActiveStory(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `artistPages/${story.artistId}/stories/${story.id}`
      );
    } finally {
      setDeletingFeedId(null);
    }
  };

  const resolveStoryTheme = useCallback(
    (story: ArtistStory) => {
      const artist = artistsById[story.artistId];
      const theme = getPageDesignTheme(artist?.designThemeId);
      const accent = theme?.accentColor || 'var(--page-theme-accent, #FF6600)';
      const secondary = theme?.secondaryColor || 'var(--page-theme-secondary, #A67B5B)';
      return {
        accent,
        secondary,
        themeLabel: theme?.label || 'Pyramide Officiel',
        cardBorderStyle: {
          borderColor: `color-mix(in srgb, ${accent} 52%, transparent)`,
          background: `linear-gradient(155deg, color-mix(in srgb, ${accent} 10%, transparent), color-mix(in srgb, ${secondary} 14%, transparent))`,
        },
        avatarStyle: {
          background: `linear-gradient(135deg, ${accent}, ${secondary})`,
          boxShadow: `0 0 0 2px color-mix(in srgb, ${accent} 38%, transparent)`,
        },
        modalStyle: {
          background: `linear-gradient(160deg, color-mix(in srgb, ${accent} 30%, #1c1612) 0%, color-mix(in srgb, ${secondary} 28%, #14100d) 55%, #0e0b09 100%)`,
          borderColor: `color-mix(in srgb, ${accent} 55%, ${secondary})`,
        },
      };
    },
    [artistsById]
  );

  useEffect(() => {
    setStoryLikedByMe(false);
    setStoryLikersOpen(false);
    setStoryLikers([]);
    if (!activeStory || !firebaseUser) return;
    let cancelled = false;
    getDoc(
      doc(db, 'artistPages', activeStory.artistId, 'stories', activeStory.id, 'likes', firebaseUser.uid)
    )
      .then((snap) => {
        if (!cancelled) setStoryLikedByMe(snap.exists());
      })
      .catch(() => {
        // Silent if offline or not yet readable
      });
    return () => {
      cancelled = true;
    };
  }, [activeStory, firebaseUser]);

  const handleToggleStoryLike = async (story: ArtistStory) => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    if (storyLikeBusy) return;
    setStoryLikeBusy(true);
    const likeRef = doc(db, 'artistPages', story.artistId, 'stories', story.id, 'likes', firebaseUser.uid);
    const storyRef = doc(db, 'artistPages', story.artistId, 'stories', story.id);
    const wasLiked = storyLikedByMe;
    const nextDelta = wasLiked ? -1 : 1;
    const nextCount = Math.max(0, (story.likesCount || 0) + nextDelta);
    try {
      if (wasLiked) {
        await deleteDoc(likeRef);
      } else {
        await setDoc(likeRef, {
          uid: firebaseUser.uid,
          storyId: story.id,
          artistId: story.artistId,
          displayName: (userProfile?.displayName || firebaseUser.displayName || 'Fan Pyramide').slice(0, 100),
          createdAt: serverTimestamp(),
        });
      }
      await updateDoc(storyRef, {
        likesCount: nextCount,
      });
      setStoryLikedByMe(!wasLiked);
      setActiveStory((cur) => (cur && cur.id === story.id ? { ...cur, likesCount: nextCount } : cur));
      setFollowedStories((prev) =>
        prev.map((s) => (s.id === story.id ? { ...s, likesCount: nextCount } : s))
      );
      if (!wasLiked) {
        await recordFanInteraction(story.artistId, 'likesCount');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `artistPages/${story.artistId}/stories/${story.id}/likes/${firebaseUser.uid}`
      );
    } finally {
      setStoryLikeBusy(false);
    }
  };

  const handleLoadStoryLikers = async (story: ArtistStory) => {
    if (!firebaseUser || (!isSuperAdmin && story.ownerId !== firebaseUser.uid)) return;
    if (storyLikersOpen) {
      setStoryLikersOpen(false);
      return;
    }
    setStoryLikersOpen(true);
    setStoryLikersLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'artistPages', story.artistId, 'stories', story.id, 'likes'), limit(50))
      );
      const list = snap.docs
        .map((d) => d.data() as StoryLikeRecord)
        .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt));
      setStoryLikers(list);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.LIST,
        `artistPages/${story.artistId}/stories/${story.id}/likes`
      );
    } finally {
      setStoryLikersLoading(false);
    }
  };

  const handleSaveEditedPostComment = async (post: ArtistPost) => {
    if (!firebaseUser || !editingPostComment || editingPostComment.postId !== post.id) return;
    const trimmed = editingPostComment.content.trim().slice(0, 600);
    if (!trimmed) return;
    const { commentId } = editingPostComment;
    setSavingCommentId(commentId);
    try {
      await updateDoc(
        doc(db, 'artistPages', post.artistId, 'posts', post.id, 'comments', commentId),
        {
          content: trimmed,
          editedAt: serverTimestamp(),
        }
      );
      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: (prev[post.id] || []).map((c) =>
          c.id === commentId ? { ...c, content: trimmed, editedAt: new Date().toISOString() } : c
        ),
      }));
      setEditingPostComment(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `artistPages/${post.artistId}/posts/${post.id}/comments/${commentId}`
      );
    } finally {
      setSavingCommentId(null);
    }
  };

  const handleSaveEditedAnnComment = async (ann: EventAnnouncement) => {
    if (!firebaseUser || !editingAnnComment || editingAnnComment.annId !== ann.id) return;
    const trimmed = editingAnnComment.content.trim().slice(0, 600);
    if (!trimmed) return;
    const { commentId } = editingAnnComment;
    setSavingCommentId(commentId);
    try {
      await updateDoc(
        doc(db, 'organizerPages', ann.organizerId, 'announcements', ann.id, 'comments', commentId),
        {
          content: trimmed,
          editedAt: serverTimestamp(),
        }
      );
      setCommentsByAnn((prev) => ({
        ...prev,
        [ann.id]: (prev[ann.id] || []).map((c) =>
          c.id === commentId ? { ...c, content: trimmed, editedAt: new Date().toISOString() } : c
        ),
      }));
      setEditingAnnComment(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `organizerPages/${ann.organizerId}/announcements/${ann.id}/comments/${commentId}`
      );
    } finally {
      setSavingCommentId(null);
    }
  };

  const isFeedEmpty =
    filteredPosts.length === 0 &&
    filteredAnnouncements.length === 0 &&
    (hasAdFreePass || activeAds.length === 0) &&
    followedStories.length === 0;

  const offlineVisibleCount = Math.min(
    OFFLINE_FEED_LIMIT,
    filteredPosts.length + filteredAnnouncements.length
  );

  return (
    <div className="space-y-8">
      {!isOnline && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Mode hors-ligne actif · Aperçu des {offlineVisibleCount} dernières publications enregistrées (photos de profil et pages incluses). Les stories 24h demandent une connexion.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('galerie')}
            className="px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-[11px] font-bold whitespace-nowrap"
          >
            Ouvrir Galerie PY
          </button>
        </div>
      )}
      {/* Quick Search + Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchQuery(searchDraft);
          }}
          className="flex items-center gap-2 flex-1 max-w-xl"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => {
                setSearchDraft(e.target.value);
                setSearchQuery(e.target.value);
              }}
              placeholder="Rechercher artiste, œuvre, événement ou entreprise..."
              className="w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 pl-10 pr-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] whitespace-nowrap"
          >
            Rechercher
          </button>
          {(searchDraft || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSearchDraft('');
                setSearchQuery('');
              }}
              aria-label="Effacer la recherche"
              className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-500 hover:text-stone-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>

        <div className="flex gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800 self-start">
          {([
            { id: 'all', label: 'Tout' },
            { id: 'posts', label: 'Artistes' },
            { id: 'events', label: 'Événements & Promos' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFeedFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                feedFilter === tab.id
                  ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Explicit Cross-Platform Search Results */}
      {normalizedSearch.length > 0 && (
        <section className="rounded-2xl border border-[#FF6600]/40 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Résultats pour « {searchQuery.trim()} » ({rankedArtists.length} artiste(s) ·{' '}
              {matchingWorks.length} œuvre(s) · {filteredAnnouncements.length} annonce(s) ·{' '}
              {filteredPosts.length} publication(s))
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('discotheque')}
              className="text-xs font-semibold text-[#FF6600] hover:underline"
            >
              Explorer toute la Boutique →
            </button>
          </div>
          {matchingWorks.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {matchingWorks.slice(0, 6).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onNavigateTab('discotheque')}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 text-left hover:border-[#FF6600] transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                      {w.title}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate">
                      {w.artistName} · {w.workType.toUpperCase()}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold text-[#FF6600] shrink-0">
                    {formatZoneAmount(w.priceFcfa, displayCurrency)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Stories 24h (Uniquement pour les abonnés) */}
      {followedStories.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Stories 24h {isPreLaunch ? '(Artistes suivis & vos tests)' : 'des artistes suivis'}
            </h2>
            <span className="text-xs text-stone-500">Texte · Image · Vidéo 10s-5m</span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {followedStories.map((story) => {
              const sTheme = resolveStoryTheme(story);
              return (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => setActiveStory(story)}
                  style={sTheme.cardBorderStyle}
                  className="shrink-0 w-48 rounded-2xl border bg-white/90 dark:bg-stone-900/90 p-4 text-left hover:brightness-105 transition-all space-y-2 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold"
                      style={sTheme.avatarStyle}
                    >
                      {story.artistName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                        <Heart className="w-3 h-3 text-[#FF6600]" />
                        {story.likesCount || 0}
                      </span>
                      {story.mediaType === 'image' && <ImageIcon className="w-4 h-4 text-[#A67B5B]" />}
                      {story.mediaType === 'video' && <Film className="w-4 h-4 text-[#FF6600]" />}
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {story.artistName}
                  </p>
                  <p className="text-xs font-medium text-stone-700 dark:text-stone-300 truncate">
                    {story.title || story.caption}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Story Modal Viewer */}
      {activeStory && (() => {
        const activeTheme = resolveStoryTheme(activeStory);
        const canViewLikers = Boolean(
          firebaseUser && (isSuperAdmin || activeStory.ownerId === firebaseUser.uid)
        );
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={() => setActiveStory(null)}
          >
            <div
              className="max-w-lg w-full max-h-[90vh] overflow-y-auto rounded-2xl border-2 p-5 sm:p-6 text-white space-y-4 shadow-2xl"
              style={activeTheme.modalStyle}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-stone-200/90">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                    style={activeTheme.avatarStyle}
                  >
                    {activeStory.artistName.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="truncate font-semibold">{activeStory.artistName} · Story 24h</span>
                </div>
                <span className="shrink-0">Expire le {formatShortDate(activeStory.expiresAt)}</span>
              </div>

              <h3 className="text-lg font-bold leading-snug">{activeStory.title}</h3>

              {activeStory.mediaType === 'image' && activeStory.mediaUrl && (
                <div
                  className="rounded-xl p-1 border"
                  style={{ borderColor: `color-mix(in srgb, ${activeTheme.accent} 45%, transparent)` }}
                >
                  <img
                    src={activeStory.mediaUrl}
                    alt={activeStory.title}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-96 object-cover rounded-lg bg-black/30"
                  />
                </div>
              )}

              {activeStory.mediaType === 'video' && activeStory.mediaUrl && (
                <div
                  className="rounded-xl p-1 border"
                  style={{ borderColor: `color-mix(in srgb, ${activeTheme.accent} 45%, transparent)` }}
                >
                  <video
                    src={activeStory.mediaUrl}
                    controls
                    autoPlay
                    playsInline
                    controlsList="nodownload"
                    className="w-full max-h-96 rounded-lg bg-black"
                    onLoadedMetadata={(e) => {
                      if (typeof activeStory.trimStartSec === 'number' && activeStory.trimStartSec > 0) {
                        e.currentTarget.currentTime = activeStory.trimStartSec;
                      }
                    }}
                    onTimeUpdate={(e) => {
                      if (
                        typeof activeStory.trimEndSec === 'number' &&
                        activeStory.trimEndSec > (activeStory.trimStartSec || 0) &&
                        e.currentTarget.currentTime >= activeStory.trimEndSec
                      ) {
                        e.currentTarget.currentTime = activeStory.trimStartSec || 0;
                        e.currentTarget.pause();
                      }
                    }}
                  />
                </div>
              )}

              {activeStory.caption && (
                <p className="text-sm leading-relaxed text-stone-100/95">{activeStory.caption}</p>
              )}

              {/* Likes bar (public counter + owner/admin private list) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={storyLikeBusy}
                    onClick={() => handleToggleStoryLike(activeStory)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                      storyLikedByMe
                        ? 'bg-rose-600/90 border-rose-400 text-white'
                        : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${storyLikedByMe ? 'fill-current' : ''}`} />
                    <span>{storyLikedByMe ? 'Aimé' : "J'aime"}</span>
                    <span className="font-mono">({activeStory.likesCount || 0})</span>
                  </button>

                  {canViewLikers && (
                    <button
                      type="button"
                      onClick={() => handleLoadStoryLikers(activeStory)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-stone-100"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Mentions J’aime</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStory(null)}
                    className="px-4 py-2 rounded-xl bg-black/40 hover:bg-black/60 text-xs font-semibold"
                  >
                    Fermer
                  </button>
                  {canViewLikers && (
                    <button
                      type="button"
                      disabled={deletingFeedId === `story:${activeStory.id}`}
                      onClick={() => handleDeleteStory(activeStory)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600/90 hover:bg-red-700 text-xs font-semibold disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Retirer</span>
                    </button>
                  )}
                </div>
              </div>

              {canViewLikers && storyLikersOpen && (
                <div className="rounded-xl border border-white/15 bg-black/40 p-3 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-stone-300">
                    Utilisateurs ayant aimé (visible uniquement par l’artiste & PY bLOOd)
                  </p>
                  {storyLikersLoading ? (
                    <p className="text-xs text-stone-300">Chargement...</p>
                  ) : storyLikers.length === 0 ? (
                    <p className="text-xs text-stone-400">Aucune mention J’aime enregistrée pour le moment.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                      {storyLikers.map((liker) => (
                        <span
                          key={liker.uid}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-white"
                        >
                          <Heart className="w-3 h-3 text-rose-400 fill-current" />
                          <span>{liker.displayName}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Two-Column Desktop Split: Left Feed (7 cols) + Right Top Charts (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-7 space-y-6">
          <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
            <div>
              <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                Fil Actu & Éven
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Artistes suivis · Événements 7 jours · Bannière PY bLOOd
              </p>
            </div>
            {hasAdFreePass && (
              <span className="text-xs font-medium text-[#FF6600]">Pass Sans Pub actif</span>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">
              <div className="h-32 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
              <div className="h-32 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
            </div>
          ) : isFeedEmpty ? (
            !isOnline ? (
              <OfflineGateCard
                sectionLabel="Aucune publication enregistrée hors-ligne"
                description="Connectez-vous une première fois à Internet pour enregistrer automatiquement vos 15 dernières publications et photos de profil. Tous vos Sons, Mix Projet, Clips et Albums achetés restent lisibles dans Galerie PY."
                onOpenGalerie={() => onNavigateTab('galerie')}
                onRetry={() => void loadFeedAndCharts()}
              />
            ) : (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#FF6600]/10 text-[#FF6600] flex items-center justify-center mx-auto">
                <Megaphone className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Fil d’actualité vierge
                </h3>
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  Aucune campagne partenaire, publication artiste ou annonce événementielle n’est disponible pour l’instant.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('pages')}
                  className="px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] transition-colors"
                >
                  Créer une Page Artiste / Organisateur
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('discotheque')}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                >
                  Ouvrir la Boutique
                </button>
              </div>
            </div>
            )
          ) : (
            <div className="space-y-5">
              {/* Campagnes Partenaires 7 jours sous Bannière PY bLOOd */}
              {!hasAdFreePass && activeAds.length > 0 && (
                <div className="rounded-2xl border border-[#FF6600]/40 bg-white dark:bg-stone-900 overflow-hidden">
                  <div className="bg-[#FF6600] text-white px-5 py-2.5 flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Page officielle {ADMIN_DISPLAY_NAME} · Campagne Partenaire</span>
                    </span>
                    <span>Diffusion 1 semaine</span>
                  </div>
                  <div className="divide-y divide-stone-100 dark:divide-stone-800">
                    {activeAds.map((ad) => (
                      <article key={ad.id} className="p-5 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            {ad.partnerLogoUrl && (
                              <img
                                src={ad.partnerLogoUrl}
                                alt={ad.partnerName}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-xl object-cover border border-stone-200 dark:border-stone-700 bg-white"
                              />
                            )}
                            <div>
                              <p className="text-xs font-bold text-[#FF6600]">{ad.partnerName}</p>
                              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                                {ad.title}
                              </h3>
                            </div>
                          </div>
                          {Boolean(ad.expiresAt) && (
                            <span className="text-[11px] text-stone-500">
                              Expire le {formatShortDate(ad.expiresAt)}
                            </span>
                          )}
                        </div>

                        {ad.mediaType === 'image' && ad.mediaUrl && (
                          <img
                            src={ad.mediaUrl}
                            alt={ad.title}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-72 object-cover rounded-xl border border-stone-200 dark:border-stone-800"
                          />
                        )}
                        {ad.mediaType === 'video' && ad.mediaUrl && (
                          <video
                            src={ad.mediaUrl}
                            controls
                            controlsList="nodownload"
                            className="w-full max-h-72 rounded-xl bg-black"
                          />
                        )}
                        {ad.body && (
                          <p className="text-sm text-stone-700 dark:text-stone-300">{ad.body}</p>
                        )}
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => onNavigateTab('compte')}
                            className="text-xs text-[#A67B5B] hover:underline"
                          >
                            Pass Publicité ({formatZoneAmount(25, displayCurrency)} / 7j · {formatZoneAmount(50, displayCurrency)} / 20j · {formatZoneAmount(75, displayCurrency)} / 30j)
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {/* Annonces Événementielles & Promotions Sociétés (7 jours) */}
              {filteredAnnouncements.map((ann) => {
                const annOrg = organizersById[ann.organizerId];
                const annTheme = getPageDesignTheme(annOrg?.designThemeId);
                const annAccent = /^#[0-9A-Fa-f]{6}$/.test(annOrg?.accentColor || '')
                  ? (annOrg?.accentColor as string)
                  : annTheme?.accentColor || '#FF6600';
                const annSecondary = /^#[0-9A-Fa-f]{6}$/.test(annOrg?.secondaryColor || '')
                  ? (annOrg?.secondaryColor as string)
                  : annTheme?.secondaryColor || '#A67B5B';
                return (
                <article
                  key={ann.id}
                  className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden"
                  style={{ borderColor: annTheme ? `${annAccent}55` : undefined }}
                >
                  <div
                    className="h-1.5 w-full"
                    style={{
                      background: `linear-gradient(90deg, ${annAccent}, ${annSecondary})`,
                    }}
                  />
                  <div className="p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold" style={{ color: annAccent }}>
                        {ann.announcementType === 'company_promo'
                          ? 'Société / Entreprise · Promo'
                          : 'Événement'}
                      </span>
                      <span>·</span>
                      <span className="font-medium text-stone-800 dark:text-stone-200">{ann.organizationName}</span>
                      <span>·</span>
                      <span>{ann.country}</span>
                      <span>·</span>
                      <span>Expire le {formatShortDate(ann.expiresAt)}</span>
                    </div>
                    {firebaseUser && (isSuperAdmin || ann.ownerId === firebaseUser.uid) && (
                      <div className="flex items-center gap-1.5">
                        {confirmDeleteAnnId === ann.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingFeedId === `ann:${ann.id}`}
                              onClick={() => handleDeleteAnnouncement(ann)}
                              className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 disabled:opacity-60"
                            >
                              {deletingFeedId === `ann:${ann.id}` ? 'Suppression...' : 'Confirmer'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAnnId(null)}
                              className="px-2 py-1 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-medium text-stone-600 dark:text-stone-300"
                            >
                              Annuler
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAnnId(ann.id)}
                            aria-label="Supprimer cette publication"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Supprimer</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">{ann.title}</h3>
                  {ann.mediaType === 'image' && ann.mediaUrl && (
                    <img
                      src={ann.mediaUrl}
                      alt={ann.title}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-80 object-cover rounded-xl border border-stone-200 dark:border-stone-800"
                    />
                  )}
                  {ann.mediaType === 'video' && ann.mediaUrl && (
                    <video
                      src={ann.mediaUrl}
                      controls
                      controlsList="nodownload"
                      className="w-full max-h-80 rounded-xl bg-black"
                    />
                  )}
                  {ann.description && (
                    <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                      {ann.description}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-4 pt-2 text-xs text-stone-600 dark:text-stone-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#A67B5B]" /> {ann.eventDate}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#A67B5B]" /> {ann.location}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-xs font-medium text-stone-800 dark:text-stone-200">
                    Tarifs annoncés : {ann.ticketPricingSummary}
                  </div>

                  {/* Unified Engagement Bar: Like, Views, Comments, Share */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="flex flex-wrap items-center gap-3 sm:gap-5">
                      <button
                        type="button"
                        onClick={() => handleLikeAnnouncement(ann)}
                        aria-label="Aimer cette annonce"
                        className={`inline-flex items-center gap-1.5 text-xs font-medium min-h-[40px] whitespace-nowrap transition-colors ${
                          likedFeedIds[`ann:${ann.id}`]
                            ? 'text-[#FF6600]'
                            : 'text-stone-600 dark:text-stone-300 hover:text-[#FF6600]'
                        }`}
                      >
                        <Heart
                          className="w-4 h-4 shrink-0"
                          fill={likedFeedIds[`ann:${ann.id}`] ? 'currentColor' : 'none'}
                        />
                        <span className="tabular-nums">{ann.likesCount || 0}</span>
                      </button>

                      <span
                        title="Nombre de vues"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400 min-h-[40px] whitespace-nowrap"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{ann.viewsCount || 0}</span>
                        <span className="hidden sm:inline">vues</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => loadAnnouncementComments(ann)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium min-h-[40px] whitespace-nowrap transition-colors ${
                          openAnnComments[ann.id]
                            ? 'text-[#FF6600]'
                            : 'text-stone-600 dark:text-stone-300 hover:text-[#FF6600]'
                        }`}
                      >
                        <MessageSquare className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">
                          {Math.max(ann.commentsCount || 0, (commentsByAnn[ann.id] || []).length)}
                        </span>
                        <span className="hidden sm:inline">Commentaires</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShareAnnouncement(ann)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-[#FF6600] min-h-[40px] whitespace-nowrap transition-colors"
                      >
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{ann.sharesCount || 0}</span>
                        <span>
                          {shareNoticePostId === `ann:${ann.id}` ? 'Partagé !' : 'Partager'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {openAnnComments[ann.id] && (
                    <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
                      {!commentsByAnn[ann.id] ? (
                        <p className="text-xs text-stone-500">Chargement des commentaires...</p>
                      ) : commentsByAnn[ann.id].length === 0 ? (
                        <p className="text-xs text-stone-500">Aucun commentaire pour le moment.</p>
                      ) : (
                        commentsByAnn[ann.id].map((cmt) => {
                          const isOwnComment = firebaseUser && cmt.authorUid === firebaseUser.uid;
                          const isEditing =
                            editingAnnComment?.annId === ann.id &&
                            editingAnnComment?.commentId === cmt.id;
                          return (
                            <div
                              key={cmt.id}
                              className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                                  {cmt.authorName}
                                  {Boolean(cmt.editedAt) && (
                                    <span className="ml-1.5 text-[10px] font-normal text-stone-400">
                                      (modifié)
                                    </span>
                                  )}
                                </p>
                                {!isEditing && (isOwnComment || isSuperAdmin) && (
                                  <div className="flex items-center gap-2.5 shrink-0">
                                    {isOwnComment && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingAnnComment({
                                            annId: ann.id,
                                            commentId: cmt.id,
                                            content: cmt.content,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-[#FF6600]"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Modifier</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={deletingFeedId === `acmt:${cmt.id}`}
                                      onClick={() => handleDeleteAnnComment(ann, cmt)}
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-red-500 disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Retirer</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                              {isEditing ? (
                                <div className="flex gap-2 pt-1">
                                  <input
                                    type="text"
                                    value={editingAnnComment.content}
                                    maxLength={600}
                                    onChange={(e) =>
                                      setEditingAnnComment((prev) =>
                                        prev ? { ...prev, content: e.target.value } : null
                                      )
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveEditedAnnComment(ann);
                                      } else if (e.key === 'Escape') {
                                        setEditingAnnComment(null);
                                      }
                                    }}
                                    className="flex-1 min-h-[36px] rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingCommentId === cmt.id}
                                    onClick={() => handleSaveEditedAnnComment(ann)}
                                    aria-label="Enregistrer le commentaire"
                                    className="min-h-[36px] px-2.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-60"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingAnnComment(null)}
                                    aria-label="Annuler la modification"
                                    className="min-h-[36px] px-2 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 text-xs"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <p className="text-sm text-stone-700 dark:text-stone-300">
                                  {cmt.content}
                                </p>
                              )}
                            </div>
                          );
                        })
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Écrire un commentaire..."
                          value={annCommentDrafts[ann.id] || ''}
                          onChange={(e) =>
                            setAnnCommentDrafts((prev) => ({ ...prev, [ann.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddAnnouncementComment(ann);
                            }
                          }}
                          className="flex-1 min-h-[40px] rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddAnnouncementComment(ann)}
                          aria-label="Envoyer le commentaire"
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                  </div>
                </article>
                );
              })}

              {/* Followed Artists' Posts */}
              {filteredPosts.map((post) => {
                const postComments = commentsByPost[post.id];
                const postArtist = artistsById[post.artistId];
                const postTheme = getPageDesignTheme(postArtist?.designThemeId);
                const postAccent = /^#[0-9A-Fa-f]{6}$/.test(postArtist?.accentColor || '')
                  ? (postArtist?.accentColor as string)
                  : postTheme?.accentColor || '#FF6600';
                const postSecondary = /^#[0-9A-Fa-f]{6}$/.test(postArtist?.secondaryColor || '')
                  ? (postArtist?.secondaryColor as string)
                  : postTheme?.secondaryColor || '#A67B5B';
                return (
                  <article
                    key={post.id}
                    className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden"
                  >
                    <div
                      className="h-1.5 w-full"
                      style={{
                        background: `linear-gradient(90deg, ${postAccent}, ${postSecondary})`,
                      }}
                    />
                    <div className="p-6 space-y-4">
                    <div className="flex items-center justify-between gap-2.5 text-xs text-stone-500 dark:text-stone-400">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-7 h-7 rounded-lg overflow-hidden shrink-0 flex items-center justify-center text-white text-[11px] font-bold"
                          style={{
                            background: `linear-gradient(135deg, ${postAccent}, ${postSecondary})`,
                          }}
                        >
                          {postArtist?.photoUrl ? (
                            <img
                              src={postArtist.photoUrl}
                              alt={post.artistName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            post.artistName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 truncate">
                          <span className="font-semibold" style={{ color: postAccent }}>
                            {post.artistName}
                          </span>{' '}
                          · {formatShortDate(post.createdAt)}
                        </div>
                      </div>
                      {firebaseUser && (isSuperAdmin || post.ownerId === firebaseUser.uid) && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {confirmDeletePostId === post.id ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingFeedId === `post:${post.id}`}
                                onClick={() => handleDeletePost(post)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 disabled:opacity-60"
                              >
                                {deletingFeedId === `post:${post.id}` ? 'Suppression...' : 'Confirmer'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePostId(null)}
                                className="px-2 py-1 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-medium text-stone-600 dark:text-stone-300"
                              >
                                Annuler
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePostId(post.id)}
                              aria-label="Supprimer cette publication"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Supprimer</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      {post.title}
                    </h3>
                    {post.mediaType === 'image' && post.mediaUrl && (
                      <img
                        src={post.mediaUrl}
                        alt={post.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-80 object-cover rounded-xl border border-stone-200 dark:border-stone-800"
                      />
                    )}
                    {post.mediaType === 'video' && post.mediaUrl && (
                      <video
                        src={post.mediaUrl}
                        controls
                        controlsList="nodownload"
                        className="w-full max-h-80 rounded-xl bg-black"
                      />
                    )}
                    {post.content && (
                      <p className="text-sm text-stone-700 dark:text-stone-300 whitespace-pre-line">
                        {post.content}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 sm:gap-5 pt-2 border-t border-stone-100 dark:border-stone-800">
                      <button
                        type="button"
                        onClick={() => handleLikePost(post)}
                        aria-label="Aimer cette publication"
                        className={`inline-flex items-center gap-1.5 text-xs font-medium min-h-[40px] whitespace-nowrap transition-colors ${
                          likedFeedIds[`post:${post.id}`]
                            ? 'text-[#FF6600]'
                            : 'text-stone-600 dark:text-stone-300 hover:text-[#FF6600]'
                        }`}
                      >
                        <Heart
                          className="w-4 h-4 shrink-0"
                          fill={likedFeedIds[`post:${post.id}`] ? 'currentColor' : 'none'}
                        />
                        <span className="tabular-nums">{post.likesCount || 0}</span>
                      </button>

                      <span
                        title="Nombre de vues"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400 min-h-[40px] whitespace-nowrap"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{post.viewsCount || 0}</span>
                        <span className="hidden sm:inline">vues</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => loadComments(post)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium min-h-[40px] whitespace-nowrap transition-colors ${
                          openPostComments[post.id]
                            ? 'text-[#FF6600]'
                            : 'text-stone-600 dark:text-stone-300 hover:text-[#FF6600]'
                        }`}
                      >
                        <MessageSquare className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">
                          {Math.max(post.commentsCount || 0, (postComments || []).length)}
                        </span>
                        <span className="hidden sm:inline">Commentaires</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSharePost(post)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-[#FF6600] min-h-[40px] whitespace-nowrap transition-colors"
                      >
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{post.sharesCount || 0}</span>
                        <span>
                          {shareNoticePostId === post.id ? 'Partagé !' : 'Partager'}
                        </span>
                      </button>
                    </div>

                    {openPostComments[post.id] && (
                      <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
                        {!postComments ? (
                          <p className="text-xs text-stone-500">Chargement des commentaires...</p>
                        ) : postComments.length === 0 ? (
                          <p className="text-xs text-stone-500">Aucun commentaire pour le moment.</p>
                        ) : (
                          postComments.map((cmt) => {
                            const isOwnComment = firebaseUser && cmt.authorUid === firebaseUser.uid;
                            const isEditing =
                              editingPostComment?.postId === post.id &&
                              editingPostComment?.commentId === cmt.id;
                            return (
                              <div
                                key={cmt.id}
                                className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                                    {cmt.authorName}
                                    {Boolean(cmt.editedAt) && (
                                      <span className="ml-1.5 text-[10px] font-normal text-stone-400">
                                        (modifié)
                                      </span>
                                    )}
                                  </p>
                                  {!isEditing && (isOwnComment || isSuperAdmin) && (
                                    <div className="flex items-center gap-2.5 shrink-0">
                                      {isOwnComment && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditingPostComment({
                                              postId: post.id,
                                              commentId: cmt.id,
                                              content: cmt.content,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-[#FF6600]"
                                        >
                                          <Pencil className="w-3 h-3" />
                                          <span>Modifier</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={deletingFeedId === `pcmt:${cmt.id}`}
                                        onClick={() => handleDeletePostComment(post, cmt)}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-red-500 disabled:opacity-50"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Retirer</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                                {isEditing ? (
                                  <div className="flex gap-2 pt-1">
                                    <input
                                      type="text"
                                      value={editingPostComment.content}
                                      maxLength={600}
                                      onChange={(e) =>
                                        setEditingPostComment((prev) =>
                                          prev ? { ...prev, content: e.target.value } : null
                                        )
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleSaveEditedPostComment(post);
                                        } else if (e.key === 'Escape') {
                                          setEditingPostComment(null);
                                        }
                                      }}
                                      className="flex-1 min-h-[36px] rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={savingCommentId === cmt.id}
                                      onClick={() => handleSaveEditedPostComment(post)}
                                      aria-label="Enregistrer le commentaire"
                                      className="min-h-[36px] px-2.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-60"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingPostComment(null)}
                                      aria-label="Annuler la modification"
                                      className="min-h-[36px] px-2 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 text-xs"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <p className="text-sm text-stone-700 dark:text-stone-300">
                                    {cmt.content}
                                  </p>
                                )}
                                {cmt.artistReply && (
                                  <div className="mt-2 pl-3 border-l border-[#FF6600] text-xs text-stone-700 dark:text-stone-300">
                                    <span className="font-semibold text-[#FF6600]">
                                      Réponse de {post.artistName} :
                                    </span>{' '}
                                    {cmt.artistReply}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Écrire un commentaire..."
                            value={commentDrafts[post.id] || ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddComment(post);
                              }
                            }}
                            className="flex-1 min-h-[40px] rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddComment(post)}
                            aria-label="Envoyer le commentaire"
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                    </div>
                  </article>
                );
              })}
              {!isOnline && (
                <div className="pt-2">
                  <OfflineGateCard
                    sectionLabel={`Limite hors-ligne atteinte (${offlineVisibleCount} publications)`}
                    description="Connectez-vous à Internet ou au Wi-Fi pour continuer à voir la suite du fil d’actualité, les stories 24h de vos artistes, la Boutique, les Pages et votre Compte. Tous vos Sons, Mix Projet, Clips et Albums achetés restent lisibles dans Galerie PY."
                    onOpenGalerie={() => onNavigateTab('galerie')}
                    onRetry={() => void loadFeedAndCharts()}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* Classements Pyramide (Top Charts par pays) */}
        <aside className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-[#FF6600]" />
              <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                Classement Pyramide
              </h2>
            </div>
            <span className="text-xs text-stone-500">Top Afrique de l’Ouest</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-stone-500 mb-1">
                Filtrer par pays
              </label>
              <select
                value={selectedCountry}
                onChange={(e) => setSelectedCountry(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs font-medium"
              >
                {WORLD_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-500 mb-1">
                Genre musical
              </label>
              <select
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs font-medium"
              >
                <option value="Tous">Tous les genres</option>
                {MUSICAL_GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400">
            Suivez vos artistes pour débloquer leur catalogue complet dans Galerie PY.
          </p>

          {rankedArtists.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-6 text-center space-y-2">
              <Sparkles className="w-5 h-5 text-[#A67B5B] mx-auto" />
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                Aucun artiste classé pour cette sélection
              </p>
              <p className="text-xs text-stone-500">
                Dès qu’une Page Artiste est approuvée par {ADMIN_DISPLAY_NAME}, elle apparaît ici.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {rankedArtists.map((artist, idx) => {
                const isFollowing = followedArtistIds.includes(artist.id);
                const artistTheme = getPageDesignTheme(artist.designThemeId);
                const artistAccent = /^#[0-9A-Fa-f]{6}$/.test(artist.accentColor || '')
                  ? (artist.accentColor as string)
                  : artistTheme?.accentColor || '#FF6600';
                const artistSecondary = /^#[0-9A-Fa-f]{6}$/.test(artist.secondaryColor || '')
                  ? (artist.secondaryColor as string)
                  : artistTheme?.secondaryColor || '#A67B5B';
                const coverImage = artist.bannerUrl || artistTheme?.coverImageUrl;
                return (
                  <div
                    key={artist.id}
                    className={`relative overflow-hidden py-3.5 px-3 my-1.5 rounded-xl flex items-center justify-between gap-3 border transition-colors ${
                      coverImage
                        ? 'border-white/15 text-white'
                        : 'border-transparent'
                    }`}
                  >
                    {coverImage && (
                      <>
                        <img
                          src={coverImage}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/70 to-black/60" />
                      </>
                    )}
                    <div className="relative z-10 flex items-center gap-3 min-w-0">
                      <span
                        className="w-6 text-sm font-bold font-mono tabular-nums"
                        style={{ color: coverImage ? '#fbbf24' : artistAccent }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div
                        className="w-9 h-9 rounded-xl overflow-hidden shrink-0 flex items-center justify-center text-white text-xs font-bold relative ring-1 ring-white/40"
                        style={{
                          background: `linear-gradient(135deg, ${artistAccent}, ${artistSecondary})`,
                        }}
                      >
                        {artist.photoUrl ? (
                          <img
                            src={artist.photoUrl}
                            alt={artist.stageName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : coverImage ? (
                          <img
                            src={coverImage}
                            alt={artist.stageName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          artist.stageName.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-sm font-bold truncate ${coverImage ? 'text-white' : 'text-stone-900 dark:text-stone-100'}`}>
                            {artist.stageName}
                          </span>
                          {artist.isCertified && (
                            <BadgeCheck
                              className="w-4 h-4 shrink-0"
                              style={{ color: artistAccent }}
                              aria-label="Artiste certifié"
                            />
                          )}
                        </div>
                        <div className={`text-xs truncate ${coverImage ? 'text-white/80' : 'text-stone-500 dark:text-stone-400'}`}>
                          {artist.genre} · {artist.country} ·{' '}
                          <span className="tabular-nums">{(artist.followersCount || 0).toLocaleString('fr-FR')}</span> abonnés ·{' '}
                          <span className="tabular-nums">{(artist.streamsCount || 0).toLocaleString('fr-FR')}</span> streams
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleFollow(artist)}
                      style={
                        !isFollowing
                          ? { backgroundColor: artistAccent }
                          : undefined
                      }
                      className={`relative z-10 shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-opacity ${
                        isFollowing
                          ? coverImage
                            ? 'bg-white/20 text-white backdrop-blur-sm border border-white/25'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200'
                          : 'text-white hover:opacity-90'
                      }`}
                    >
                      {isFollowing ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Suivi</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Suivre</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* Vitrine publique en lecture seule — Certification Disc Pyramide */}
      <DiscCertificationShowcase />

      {/* Avis vérifiés en direct des fans d'Afrique de l'Ouest */}
      <FanReviewsSection variant="app" onRequestAuth={onOpenAuth} />
    </div>
  );
};
