import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  BarChart3,
  CalendarPlus,
  Camera,
  Check,
  CreditCard,
  FileAudio,
  FileSignature,
  Film,
  Globe,
  Heart,
  Image as ImageIcon,
  MessageSquareReply,
  Moon,
  Music2,
  Palette,
  Pencil,
  RefreshCw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PageDashboardPanel } from './PageDashboardPanel';
import { PageThemeAnimatedOverlay } from './PageThemeAnimatedOverlay';
import { PaymentOperatorBadge } from './PaymentOperatorBadge';
import {
  PaymentRequestStatus,
  type PaymentRequestFeedback,
} from './PaymentRequestStatus';
import { DiscCertificationShowcase } from './DiscCertificationShowcase';
import { RightsDeclarationContractPanel } from './RightsDeclarationContractPanel';
import { PyramideLogo } from './PyramideLogo';
import { PyramidePartnerContractCard } from './PyramidePartnerContractCard';
import { MediaEditorModal, type MediaEditorResult } from './MediaEditorModal';
import {
  buildDefaultRightsDeclaration,
  validateRightsDeclaration,
} from '../shared/rightsDeclarationSchema';
import { db, formatShortDate, handleFirestoreError, OperationType, toDateMs } from '../lib/firebase';
import { getVideoDurationSeconds, uploadLocalMediaFile } from '../lib/mediaUpload';
import { useAuth } from '../context/AuthContext';
import {
  ADMIN_DISPLAY_NAME,
  AI_AUTO_APPROVAL_DELAY_MS,
  CURRENT_DESIGN_SEASON_YEAR,
  DEFAULT_ARTIST_SHARE_PERCENT,
  DEFAULT_PRODUCTION_SHARE_PERCENT,
  DEFAULT_SCHEDULED_PAYOUT_AMOUNT_FCFA,
  INDEPENDENT_SPLIT_RULES,
  LABEL_SPLIT_RULES,
  MAX_PAGES_PER_DEVICE,
  MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA,
  MIN_WORK_PRICE_FCFA,
  MUSICAL_GENRES,
  OPERATOR_FEE_PERCENT,
  OPERATOR_LABELS,
  PAGE_DESIGN_THEMES,
  PAYMENT_OPERATOR_GROUPS,
  PAYOUT_CHANNELS,
  PROJECT_GENRES,
  ARTIST_SUBSCRIPTION_PLANS,
  ORGANIZER_SUBSCRIPTION_PLANS,
  STANDARD_WORK_PRICES_FCFA,
  SUPPORTED_DISPLAY_CURRENCIES,
  WORLD_COUNTRIES,
  calculateSubscriptionAmount,
  computeArtistRegimeSplits,
  formatBytes,
  formatFcfa,
  formatZoneAmount,
  getDefaultCurrencyForCountry,
  getPageDesignTheme,
  sanitizeId,
  type DisplayCurrencyCode,
  type PaymentOperator,
  type PayoutChannelId,
  type SubscriptionPlanId,
} from '../shared/pyramideLogic';
import type {
  AnnouncementType,
  ArtistDistributionRegime,
  ArtistLegalContract,
  ArtistPayoutMode,
  ArtistPage,
  ArtistPost,
  ArtistStory,
  EventAnnouncement,
  MusicalWork,
  OrganizerCategory,
  PageDesignThemeId,
  PostComment,
  ProjectGenre,
  PyramideRightsDeclaration,
  SocialMediaType,
  WorkTrackItem,
  WorkType,
} from '../types/pyramide';

interface PagesCreatorViewProps {
  onOpenAuth: () => void;
}

const ARTIST_THEME_PRESETS = [
  { name: 'Pyramide Orange', accent: '#FF6600', secondary: '#A67B5B' },
  { name: 'Abidjan Or', accent: '#D97706', secondary: '#78350F' },
  { name: 'Lagos Néon', accent: '#E11D48', secondary: '#4338CA' },
  { name: 'Émeraude Studio', accent: '#059669', secondary: '#0F766E' },
  { name: 'Cobalt Royal', accent: '#2563EB', secondary: '#1E293B' },
  { name: 'Violet Scène', accent: '#9333EA', secondary: '#3B0764' },
];

interface DraftTrackSlot {
  id: string;
  title: string;
  lyrics: string;
  audioFile: File;
}

const DEVICE_PAGE_LOCK_KEY = 'pyramide_device_page_lock_v1';

interface DevicePageLock {
  pageId: string;
  pageType: 'artist' | 'organizer';
  ownerId: string;
  pageName: string;
}

function readDevicePageLock(): DevicePageLock | null {
  try {
    const raw = window.localStorage.getItem(DEVICE_PAGE_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DevicePageLock>;
    if (
      typeof parsed.pageId === 'string' &&
      parsed.pageId &&
      (parsed.pageType === 'artist' || parsed.pageType === 'organizer') &&
      typeof parsed.ownerId === 'string'
    ) {
      return {
        pageId: parsed.pageId,
        pageType: parsed.pageType,
        ownerId: parsed.ownerId,
        pageName: typeof parsed.pageName === 'string' ? parsed.pageName : 'Page existante',
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeDevicePageLock(lock: DevicePageLock | null): void {
  try {
    if (!lock) {
      window.localStorage.removeItem(DEVICE_PAGE_LOCK_KEY);
    } else {
      window.localStorage.setItem(DEVICE_PAGE_LOCK_KEY, JSON.stringify(lock));
    }
  } catch {
    // ignore storage errors
  }
}

export const PagesCreatorView: React.FC<PagesCreatorViewProps> = ({ onOpenAuth }) => {
  const {
    firebaseUser,
    userProfile,
    myArtistPages,
    myOrganizerPages,
    platformConfig,
    isSuperAdmin,
    refreshUserData,
    displayCurrency,
    isManualCurrency,
    setDisplayCurrency,
    resetZoneCurrency,
  } = useAuth();

  const isPreLaunch = platformConfig.preLaunchMode !== false;
  const hasFullPreLaunchAccess = isPreLaunch || isSuperAdmin;

  const [section, setSection] = useState<'artist' | 'organizer'>('artist');
  const [viewMode, setViewMode] = useState<'manage' | 'dashboard'>('manage');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [artistSubFeedback, setArtistSubFeedback] = useState<PaymentRequestFeedback>({
    phase: 'idle',
  });
  const [orgSubFeedback, setOrgSubFeedback] = useState<PaymentRequestFeedback>({
    phase: 'idle',
  });
  const subLockRef = useRef(false);
  const artistSubKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const orgSubKeyRef = useRef<{ sig: string; key: string } | null>(null);

  // Page delete confirmations (inline, never window.confirm)
  const [confirmDeleteArtist, setConfirmDeleteArtist] = useState(false);
  const [confirmDeleteOrganizer, setConfirmDeleteOrganizer] = useState(false);

  // Artist creation form (Bloc Artiste + Bloc Production)
  const [artistLastName, setArtistLastName] = useState('');
  const [artistFirstName, setArtistFirstName] = useState('');
  const [artistStageName, setArtistStageName] = useState('');
  const [artistBirthDate, setArtistBirthDate] = useState('');
  const [artistGenre, setArtistGenre] = useState<string>(MUSICAL_GENRES[0]);
  const [artistCountry, setArtistCountry] = useState<string>("Côte d'Ivoire");
  const [artistPhone, setArtistPhone] = useState('');
  const [artistEmail, setArtistEmail] = useState('');
  const [artistTxNum, setArtistTxNum] = useState('');
  const [artistPayoutChannel, setArtistPayoutChannel] = useState<PayoutChannelId>('orange_money_payout');
  const [artistPayoutChoice, setArtistPayoutChoice] = useState<'' | ArtistPayoutMode>('');
  const [scheduledPayoutAmountFcfa, setScheduledPayoutAmountFcfa] = useState<number>(
    DEFAULT_SCHEDULED_PAYOUT_AMOUNT_FCFA
  );
  const [artistSharePct] = useState<number>(DEFAULT_ARTIST_SHARE_PERCENT);
  const [artistRegime, setArtistRegime] = useState<ArtistDistributionRegime>('label');
  const [hasManager, setHasManager] = useState<boolean>(true);
  const [hasPublisher, setHasPublisher] = useState<boolean>(false);
  const [hasFeaturing, setHasFeaturing] = useState<boolean>(false);

  const [prodLastName, setProdLastName] = useState('');
  const [prodFirstName, setProdFirstName] = useState('');
  const [prodCompanyName, setProdCompanyName] = useState('');
  const [prodBirthDate, setProdBirthDate] = useState('');
  const [prodPhone, setProdPhone] = useState('');
  const [prodEmail, setProdEmail] = useState('');
  const [prodTxNum, setProdTxNum] = useState('');
  const [prodPayoutChannel, setProdPayoutChannel] = useState<PayoutChannelId>('orange_money_payout');

  // Formalité obligatoire avant ouverture de page : Contrat d'adhésion et de droits d'auteur (dispensé pour l'administrateur)
  const [rightsDraft, setRightsDraft] = useState<PyramideRightsDeclaration>(() =>
    buildDefaultRightsDeclaration(
      {
        id: 'pending',
        ownerId: '',
        stageName: '',
        genre: MUSICAL_GENRES[0],
        country: "Côte d'Ivoire",
        productionName: '',
        artistTransactionNumber: '',
        productionTransactionNumber: '',
        artistSharePercent: DEFAULT_ARTIST_SHARE_PERCENT,
        productionSharePercent: DEFAULT_PRODUCTION_SHARE_PERCENT,
        artistRegime: 'label',
        hasManager: true,
        hasPublisher: false,
        hasFeaturing: false,
        isCertified: false,
        certificationStatus: 'none',
        eligibilityStatus: 'pending',
        subscriptionPlan: 'none',
        streamsCount: 0,
        salesCount: 0,
        viewsCount: 0,
        likesCount: 0,
        followersCount: 0,
      },
      'label'
    )
  );

  // Artist active management states
  const activeArtist = myArtistPages[0] ?? null;
  const [artistContract, setArtistContract] = useState<ArtistLegalContract | null>(null);
  const [myWorks, setMyWorks] = useState<MusicalWork[]>([]);
  const [myPosts, setMyPosts] = useState<ArtistPost[]>([]);
  const [myStories, setMyStories] = useState<ArtistStory[]>([]);
  const [postComments, setPostComments] = useState<Record<string, PostComment[]>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Subscription state
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>('3m');
  const [subOperator, setSubOperator] = useState<PaymentOperator>('orange_money');

  // Work upload form (Bibliothèque — local device files only)
  const [workTitle, setWorkTitle] = useState('');
  const [workProjectName, setWorkProjectName] = useState('');
  const [workProjectGenre, setWorkProjectGenre] = useState<ProjectGenre>('Mix Projet');
  const [workType, setWorkType] = useState<WorkType>('single');
  const [workReleaseDate, setWorkReleaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [workPrice, setWorkPrice] = useState<number>(STANDARD_WORK_PRICES_FCFA.single);
  const [workTxNumber, setWorkTxNumber] = useState('');
  const [workLyrics, setWorkLyrics] = useState('');
  const [linkedSingleId, setLinkedSingleId] = useState('');
  // Single / Clip media file & shared unique cover (used by Single, Clip, Mixtape & Album)
  const [singleMediaFile, setSingleMediaFile] = useState<File | null>(null);
  const [singleCoverFile, setSingleCoverFile] = useState<File | null>(null);
  const [singleCoverPreviewUrl, setSingleCoverPreviewUrl] = useState<string | null>(null);
  // Mixtape / Album unlimited track slots
  const [trackSlots, setTrackSlots] = useState<DraftTrackSlot[]>([]);
  const [workUploadStatus, setWorkUploadStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!singleCoverFile) {
      setSingleCoverPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(singleCoverFile);
    setSingleCoverPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [singleCoverFile]);

  // Story 24h form (text / image + title / video 10s-5m + title)
  const [storyMediaType, setStoryMediaType] = useState<SocialMediaType>('text');
  const [storyTitle, setStoryTitle] = useState('');
  const [storyCaption, setStoryCaption] = useState('');
  const [storyMediaFile, setStoryMediaFile] = useState<File | null>(null);
  const [storyVideoDuration, setStoryVideoDuration] = useState<number>(0);
  const [storyTrimRange, setStoryTrimRange] = useState<{ start: number; end: number } | null>(null);
  const [storyAccent, setStoryAccent] = useState('#FF6600');
  const [editorTarget, setEditorTarget] = useState<null | {
    target: 'story' | 'post' | 'cover';
    file: File;
  }>(null);
  const [storyLikesModal, setStoryLikesModal] = useState<null | {
    story: ArtistStory;
    loading: boolean;
    likers: Array<{ uid: string; displayName: string; createdAt?: unknown }>;
  }>(null);

  // Artist Post form (text / image + title / video 10s-10m + title)
  const [postMediaType, setPostMediaType] = useState<SocialMediaType>('text');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postMediaFile, setPostMediaFile] = useState<File | null>(null);
  const [postVideoDuration, setPostVideoDuration] = useState<number>(0);

  // Production Change form
  const [showProdChange, setShowProdChange] = useState(false);
  const [newProdLastName, setNewProdLastName] = useState('');
  const [newProdFirstName, setNewProdFirstName] = useState('');
  const [newProdCompany, setNewProdCompany] = useState('');
  const [newProdBirthDate, setNewProdBirthDate] = useState('');
  const [newProdPhone, setNewProdPhone] = useState('');
  const [newProdEmail, setNewProdEmail] = useState('');
  const [newProdTxNum, setNewProdTxNum] = useState('');
  const [newProdPayoutChannel, setNewProdPayoutChannel] = useState<PayoutChannelId>('orange_money_payout');
  const [newArtistSharePct] = useState<number>(DEFAULT_ARTIST_SHARE_PERCENT);
  const [changeReason, setChangeReason] = useState('');

  // Artist page edit state
  const [showEditArtist, setShowEditArtist] = useState(false);
  const [editStageName, setEditStageName] = useState('');
  const [editArtistGenre, setEditArtistGenre] = useState<string>(MUSICAL_GENRES[0]);
  const [editArtistCountry, setEditArtistCountry] = useState<string>("Côte d'Ivoire");
  const [editArtistTxNum, setEditArtistTxNum] = useState('');
  const [editArtistPayoutMode, setEditArtistPayoutMode] = useState<ArtistPayoutMode>('direct');
  const [editScheduledPayoutAmountFcfa, setEditScheduledPayoutAmountFcfa] = useState<number>(
    DEFAULT_SCHEDULED_PAYOUT_AMOUNT_FCFA
  );
  const [editArtistBio, setEditArtistBio] = useState('');
  const [editArtistPhotoUrl, setEditArtistPhotoUrl] = useState('');
  const [editArtistBannerUrl, setEditArtistBannerUrl] = useState('');
  const [editArtistAccentColor, setEditArtistAccentColor] = useState('#FF6600');
  const [editArtistSecondaryColor, setEditArtistSecondaryColor] = useState('#A67B5B');
  const [editArtistDesignTheme, setEditArtistDesignTheme] = useState<PageDesignThemeId | ''>('');
  const [editArtistDesignThemeMode, setEditArtistDesignThemeMode] = useState<'day' | 'night'>('night');

  // Inline edit state for published works & posts
  const [editingWorkId, setEditingWorkId] = useState<string | null>(null);
  const [editWorkTitle, setEditWorkTitle] = useState('');
  const [editWorkProjectName, setEditWorkProjectName] = useState('');
  const [editWorkProjectGenre, setEditWorkProjectGenre] = useState<ProjectGenre>('Mix Projet');
  const [editWorkTxNumber, setEditWorkTxNumber] = useState('');
  const [editWorkLyrics, setEditWorkLyrics] = useState('');
  const [editWorkTrackLyrics, setEditWorkTrackLyrics] = useState<string[]>([]);
  const [editWorkPrice, setEditWorkPrice] = useState<number>(STANDARD_WORK_PRICES_FCFA.single);
  const [newTrackTitleInput, setNewTrackTitleInput] = useState('');

  // Artist authenticity verification proof state
  const [showAuthenticityPanel, setShowAuthenticityPanel] = useState(false);
  const [cniNumberInput, setCniNumberInput] = useState('');
  const [selfieVideoUrlInput, setSelfieVideoUrlInput] = useState('');
  const [selfieVideoDuration, setSelfieVideoDuration] = useState<number>(0);
  const [authenticityEmailInput, setAuthenticityEmailInput] = useState('');
  const [emailConfirmedInput, setEmailConfirmedInput] = useState(false);
  const [uploadingSelfie, setUploadingSelfie] = useState(false);

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostTitle, setEditPostTitle] = useState('');
  const [editPostContent, setEditPostContent] = useState('');

  // Organizer / Company creation & announcements (text / image + title / video 10s-10m + title)
  const activeOrganizer = myOrganizerPages[0] ?? null;

  // Protocole continuité : auto-approbation IA après 1 heure sans réponse du Fondateur
  useEffect(() => {
    if (!activeArtist || !firebaseUser) return;
    const isPending =
      activeArtist.authenticityStatus === 'pending' ||
      activeArtist.eligibilityStatus === 'pending' ||
      (!activeArtist.isCertified && activeArtist.certificationStatus === 'pending');
    if (!isPending) return;
    const submittedMs = toDateMs(
      activeArtist.authenticitySubmittedAt || activeArtist.updatedAt || activeArtist.createdAt
    );
    if (!submittedMs || Date.now() - submittedMs < AI_AUTO_APPROVAL_DELAY_MS) return;

    let cancelled = false;
    const approveByAi = async () => {
      try {
        await updateDoc(doc(db, 'artistPages', activeArtist.id), {
          eligibilityStatus: 'approved',
          isCertified: true,
          certificationStatus: 'approved',
          authenticityStatus: 'verified',
          autoApprovedByAi: true,
          autoApprovedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        if (!cancelled) {
          await refreshUserData();
          setStatusMsg(
            'Votre page a été approuvée par la Direction IA Pyramide après 1 heure sans réponse du Fondateur (protocole & légalité).'
          );
        }
      } catch {
        // silent fallback if rules block owner self-approval; AdminDashboardView also runs this check
      }
    };
    void approveByAi();
    return () => {
      cancelled = true;
    };
  }, [activeArtist, firebaseUser, refreshUserData]);
  const [devicePageLock, setDevicePageLock] = useState<DevicePageLock | null>(() => readDevicePageLock());
  const [orgName, setOrgName] = useState('');
  const [orgCategory, setOrgCategory] = useState<OrganizerCategory>('event_organizer');
  const [orgCountry, setOrgCountry] = useState("Côte d'Ivoire");
  const [orgDesc, setOrgDesc] = useState('');
  const [orgPlan, setOrgPlan] = useState<SubscriptionPlanId>('3m');
  const [orgOperator, setOrgOperator] = useState<PaymentOperator>('wave');
  const pageZoneCountry =
    section === 'artist'
      ? activeArtist?.country || artistCountry
      : activeOrganizer?.country || orgCountry;
  const creatorCurrency: DisplayCurrencyCode = isManualCurrency
    ? displayCurrency
    : pageZoneCountry
      ? getDefaultCurrencyForCountry(pageZoneCountry)
      : displayCurrency;
  const [myAnnouncements, setMyAnnouncements] = useState<EventAnnouncement[]>([]);
  const [annType, setAnnType] = useState<AnnouncementType>('event');
  const [annMediaType, setAnnMediaType] = useState<SocialMediaType>('text');
  const [annTitle, setAnnTitle] = useState('');
  const [annDate, setAnnDate] = useState('');
  const [annLocation, setAnnLocation] = useState('');
  const [annCountry, setAnnCountry] = useState("Côte d'Ivoire");
  const [annPricing, setAnnPricing] = useState('');
  const [annDesc, setAnnDesc] = useState('');
  const [annMediaFile, setAnnMediaFile] = useState<File | null>(null);
  const [annVideoDuration, setAnnVideoDuration] = useState<number>(0);

  // Organizer / Company page edit state
  const [showEditOrganizer, setShowEditOrganizer] = useState(false);
  const [editOrgName, setEditOrgName] = useState('');
  const [editOrgCategory, setEditOrgCategory] = useState<OrganizerCategory>('event_organizer');
  const [editOrgCountry, setEditOrgCountry] = useState<string>("Côte d'Ivoire");
  const [editOrgDesc, setEditOrgDesc] = useState('');
  const [editOrgPhotoUrl, setEditOrgPhotoUrl] = useState('');
  const [editOrgBannerUrl, setEditOrgBannerUrl] = useState('');
  const [editOrgAccentColor, setEditOrgAccentColor] = useState('#FF6600');
  const [editOrgSecondaryColor, setEditOrgSecondaryColor] = useState('#A67B5B');
  const [editOrgDesignTheme, setEditOrgDesignTheme] = useState<PageDesignThemeId | ''>('');
  const [editOrgDesignThemeMode, setEditOrgDesignThemeMode] = useState<'day' | 'night'>('night');

  const loadCreatorDetails = useCallback(async () => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) return;

    if (activeArtist) {
      try {
        const [contractSnap, postsSnap, storiesSnap, worksSnap] = await Promise.all([
          getDoc(doc(db, 'artistPages', activeArtist.id, 'legal', 'contract')),
          getDocs(query(collection(db, 'artistPages', activeArtist.id, 'posts'), limit(20))),
          getDocs(query(collection(db, 'artistPages', activeArtist.id, 'stories'), limit(20))),
          getDocs(query(collection(db, 'works'), where('artistId', '==', activeArtist.id), limit(50))),
        ]);
        if (contractSnap.exists()) setArtistContract(contractSnap.data() as ArtistLegalContract);
        const postsList = postsSnap.docs
          .map((d) => ({ ...(d.data() as ArtistPost), id: d.id }))
          .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt));
        setMyPosts(postsList);

        const cMap: Record<string, PostComment[]> = {};
        await Promise.all(
          postsList.map(async (p) => {
            const cSnap = await getDocs(
              query(collection(db, 'artistPages', activeArtist.id, 'posts', p.id, 'comments'), limit(20))
            );
            cMap[p.id] = cSnap.docs.map((c) => ({ ...(c.data() as PostComment), id: c.id }));
          })
        );
        setPostComments(cMap);

        setMyStories(storiesSnap.docs.map((d) => ({ ...(d.data() as ArtistStory), id: d.id })));
        setMyWorks(worksSnap.docs.map((d) => ({ ...(d.data() as MusicalWork), id: d.id })));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `artistPages/${activeArtist.id}`);
      }
    }

    if (activeOrganizer) {
      try {
        const annSnap = await getDocs(
          query(collection(db, 'organizerPages', activeOrganizer.id, 'announcements'), limit(20))
        );
        setMyAnnouncements(
          annSnap.docs.map((d) => ({ ...(d.data() as EventAnnouncement), id: d.id }))
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `organizerPages/${activeOrganizer.id}/announcements`);
      }
    }
  }, [firebaseUser, activeArtist, activeOrganizer, isPreLaunch]);

  useEffect(() => {
    loadCreatorDetails();
  }, [loadCreatorDetails]);

  useEffect(() => {
    if (!firebaseUser) return;
    if (activeArtist) {
      const nextLock: DevicePageLock = {
        pageId: activeArtist.id,
        pageType: 'artist',
        ownerId: firebaseUser.uid,
        pageName: activeArtist.stageName,
      };
      writeDevicePageLock(nextLock);
      setDevicePageLock(nextLock);
      return;
    }
    if (activeOrganizer) {
      const nextLock: DevicePageLock = {
        pageId: activeOrganizer.id,
        pageType: 'organizer',
        ownerId: firebaseUser.uid,
        pageName: activeOrganizer.organizationName,
      };
      writeDevicePageLock(nextLock);
      setDevicePageLock(nextLock);
      return;
    }

    const stored = readDevicePageLock();
    if (!stored) {
      setDevicePageLock(null);
      return;
    }
    if (stored.ownerId !== firebaseUser.uid) {
      writeDevicePageLock(null);
      setDevicePageLock(null);
      return;
    }
    let cancelled = false;
    const colName = stored.pageType === 'artist' ? 'artistPages' : 'organizerPages';
    getDoc(doc(db, colName, stored.pageId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          writeDevicePageLock(null);
          setDevicePageLock(null);
        } else {
          setDevicePageLock(stored);
        }
      })
      .catch(() => {
        if (!cancelled) {
          writeDevicePageLock(null);
          setDevicePageLock(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, activeArtist, activeOrganizer]);

  useEffect(() => {
    if (!activeArtist) return;
    setEditStageName(activeArtist.stageName || '');
    setEditArtistGenre(activeArtist.genre || MUSICAL_GENRES[0]);
    setEditArtistCountry(activeArtist.country || "Côte d'Ivoire");
    setEditArtistTxNum(activeArtist.artistTransactionNumber || '');
    setEditArtistPayoutMode(activeArtist.payoutMode === 'scheduled' ? 'scheduled' : 'direct');
    setEditScheduledPayoutAmountFcfa(
      activeArtist.scheduledPayoutAmountFcfa && activeArtist.scheduledPayoutAmountFcfa >= MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA
        ? activeArtist.scheduledPayoutAmountFcfa
        : DEFAULT_SCHEDULED_PAYOUT_AMOUNT_FCFA
    );
    setEditArtistBio(activeArtist.bio || '');
    setEditArtistPhotoUrl(activeArtist.photoUrl || '');
    setEditArtistBannerUrl(activeArtist.bannerUrl || '');
    setEditArtistAccentColor(
      /^#[0-9A-Fa-f]{6}$/.test(activeArtist.accentColor || '')
        ? (activeArtist.accentColor as string)
        : '#FF6600'
    );
    setEditArtistSecondaryColor(
      /^#[0-9A-Fa-f]{6}$/.test(activeArtist.secondaryColor || '')
        ? (activeArtist.secondaryColor as string)
        : '#A67B5B'
    );
    setEditArtistDesignTheme((activeArtist.designThemeId as PageDesignThemeId) || '');
    setEditArtistDesignThemeMode(activeArtist.designThemeMode === 'day' ? 'day' : 'night');
    setCniNumberInput(activeArtist.cniNumber || '');
    setSelfieVideoUrlInput(activeArtist.selfieVideoUrl || '');
    setAuthenticityEmailInput(activeArtist.authenticityEmail || firebaseUser?.email || '');
    setEmailConfirmedInput(Boolean(activeArtist.emailConfirmed || firebaseUser?.emailVerified));
  }, [activeArtist, firebaseUser]);

  useEffect(() => {
    if (!activeOrganizer) return;
    setEditOrgName(activeOrganizer.organizationName || '');
    setEditOrgCategory(activeOrganizer.pageCategory || 'event_organizer');
    setEditOrgCountry(activeOrganizer.country || "Côte d'Ivoire");
    setEditOrgDesc(activeOrganizer.description || '');
    setEditOrgPhotoUrl(activeOrganizer.photoUrl || '');
    setEditOrgBannerUrl(activeOrganizer.bannerUrl || '');
    setEditOrgAccentColor(
      /^#[0-9A-Fa-f]{6}$/.test(activeOrganizer.accentColor || '')
        ? (activeOrganizer.accentColor as string)
        : '#FF6600'
    );
    setEditOrgSecondaryColor(
      /^#[0-9A-Fa-f]{6}$/.test(activeOrganizer.secondaryColor || '')
        ? (activeOrganizer.secondaryColor as string)
        : '#A67B5B'
    );
    setEditOrgDesignTheme((activeOrganizer.designThemeId as PageDesignThemeId) || '');
    setEditOrgDesignThemeMode(activeOrganizer.designThemeMode === 'day' ? 'day' : 'night');
    setAnnType(activeOrganizer.pageCategory === 'company_enterprise' ? 'company_promo' : 'event');
  }, [activeOrganizer]);

  if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch) || !userProfile) {
    const waitingProfile = Boolean(firebaseUser && !userProfile);
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center space-y-4">
        <FileSignature className="w-10 h-10 text-[#FF6600] mx-auto" />
        <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
          {waitingProfile
            ? 'Finalisez votre profil avant de créer une Page'
            : 'Espace Pages Artistes, Organisateurs & Sociétés'}
        </h2>
        <p className="text-sm text-stone-500 max-w-md mx-auto">
          {waitingProfile
            ? 'Votre compte Google / iCloud est connecté. Complétez votre nom, prénom, date de naissance et acceptez la charte pour débloquer la création de Page.'
            : 'Connectez-vous avec votre compte Google, Gmail ou iCloud pour créer une Page Artiste ou une Page Organisateur / Société & Entreprise.'}
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
        >
          {waitingProfile ? 'Finaliser mon profil maintenant' : 'Se connecter / S’inscrire'}
        </button>
      </div>
    );
  }

  const handleWorkTypeChange = (nextType: WorkType) => {
    setWorkType(nextType);
    setSingleMediaFile(null);
    setSingleCoverFile(null);
    setTrackSlots([]);
    setLinkedSingleId('');
    setErrorMsg(null);
    setWorkPrice(STANDARD_WORK_PRICES_FCFA[nextType]);
  };

  const handleBatchAudioSelect = (
    e: React.ChangeEvent<HTMLInputElement>,
    append = false
  ) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setTrackSlots((prev) => {
      const base = append ? prev : [];
      const next = [
        ...base,
        ...files.map((file, idx) => ({
          id: `${Date.now()}_${base.length + idx}_${file.name}`,
          title: file.name.replace(/\.[^/.]+$/, ''),
          lyrics: '',
          audioFile: file,
        })),
      ];
      setErrorMsg(null);
      return next;
    });
  };

  const handleRemoveTrackSlot = (index: number) => {
    setTrackSlots((prev) => prev.filter((_, i) => i !== index));
    setErrorMsg(null);
  };

  const handleMoveTrackSlot = (index: number, direction: -1 | 1) => {
    setTrackSlots((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleTrackTitleChange = (index: number, title: string) => {
    setTrackSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, title } : slot))
    );
  };

  const handleTrackLyricsChange = (index: number, lyrics: string) => {
    setTrackSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, lyrics } : slot))
    );
  };

  const handleStoryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setErrorMsg(null);
    setStoryVideoDuration(0);
    setStoryTrimRange(null);
    if (!file) {
      setStoryMediaFile(null);
      return;
    }
    if (storyMediaType === 'video') {
      try {
        const dur = await getVideoDurationSeconds(file);
        if (dur < 10 || dur > 300) {
          setErrorMsg(
            `La vidéo de Story 24h doit durer entre 10 secondes et 5 minutes (durée détectée : ${Math.round(dur)}s).`
          );
          setStoryMediaFile(null);
          return;
        }
        setStoryVideoDuration(Math.round(dur));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Vidéo invalide.');
        setStoryMediaFile(null);
        return;
      }
    }
    setStoryMediaFile(file);
  };

  const handleApplyMediaEdit = (result: MediaEditorResult) => {
    if (!editorTarget) return;
    if (editorTarget.target === 'cover') {
      setSingleCoverFile(result.file);
    } else if (editorTarget.target === 'story') {
      setStoryMediaFile(result.file);
      if (typeof result.durationSeconds === 'number') {
        setStoryVideoDuration(result.durationSeconds);
      }
      if (typeof result.trimStartSec === 'number' && typeof result.trimEndSec === 'number') {
        setStoryTrimRange({ start: result.trimStartSec, end: result.trimEndSec });
      } else {
        setStoryTrimRange(null);
      }
    } else if (editorTarget.target === 'post') {
      setPostMediaFile(result.file);
      if (typeof result.durationSeconds === 'number') {
        setPostVideoDuration(result.durationSeconds);
      }
    }
    setEditorTarget(null);
  };

  const handleOpenStoryLikesModal = async (story: ArtistStory) => {
    if (!activeArtist) return;
    setStoryLikesModal({ story, loading: true, likers: [] });
    try {
      const snap = await getDocs(
        query(collection(db, 'artistPages', activeArtist.id, 'stories', story.id, 'likes'), limit(50))
      );
      const likers = snap.docs
        .map((d) => d.data() as { uid: string; displayName: string; createdAt?: unknown })
        .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt));
      setStoryLikesModal({ story, loading: false, likers });
    } catch (err) {
      setStoryLikesModal(null);
      handleFirestoreError(
        err,
        OperationType.LIST,
        `artistPages/${activeArtist.id}/stories/${story.id}/likes`
      );
    }
  };

  const handlePostFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setErrorMsg(null);
    setPostVideoDuration(0);
    if (!file) {
      setPostMediaFile(null);
      return;
    }
    if (postMediaType === 'video') {
      try {
        const dur = await getVideoDurationSeconds(file);
        if (dur < 10 || dur > 600) {
          setErrorMsg(
            `La vidéo du Fil d'actualité doit durer entre 10 secondes et 10 minutes (durée détectée : ${Math.round(dur)}s).`
          );
          setPostMediaFile(null);
          return;
        }
        setPostVideoDuration(Math.round(dur));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Vidéo invalide.');
        setPostMediaFile(null);
        return;
      }
    }
    setPostMediaFile(file);
  };

  const handleAnnFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setErrorMsg(null);
    setAnnVideoDuration(0);
    if (!file) {
      setAnnMediaFile(null);
      return;
    }
    if (annMediaType === 'video') {
      try {
        const dur = await getVideoDurationSeconds(file);
        if (dur < 10 || dur > 600) {
          setErrorMsg(
            `La vidéo d'annonce doit durer entre 10 secondes et 10 minutes (durée détectée : ${Math.round(dur)}s).`
          );
          setAnnMediaFile(null);
          return;
        }
        setAnnVideoDuration(Math.round(dur));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Vidéo invalide.');
        setAnnMediaFile(null);
        return;
      }
    }
    setAnnMediaFile(file);
  };

  const totalOwnedPagesCount = myArtistPages.length + myOrganizerPages.length;
  const maxPagesForCurrentUser = isSuperAdmin ? 2 : MAX_PAGES_PER_DEVICE;
  const blockedByDevicePageLock = Boolean(
    !isSuperAdmin &&
      devicePageLock &&
      devicePageLock.pageId !== activeArtist?.id &&
      devicePageLock.pageId !== activeOrganizer?.id
  );
  const pageLimitReached = totalOwnedPagesCount >= maxPagesForCurrentUser || blockedByDevicePageLock;

  const handleCreateArtistPage = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (pageLimitReached) {
      setErrorMsg(
        isSuperAdmin
          ? 'Limite administrateur atteinte : 2 Pages maximum sur cet appareil.'
          : 'Limite atteinte : 1 seule Page (Artiste ou Organisateur / Société) est autorisée par compte et par appareil.'
      );
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!artistLastName.trim()) return setErrorMsg('Veuillez renseigner le Nom de l’artiste.');
    if (!artistFirstName.trim()) return setErrorMsg('Veuillez renseigner le Prénom de l’artiste.');
    if (!artistStageName.trim()) return setErrorMsg('Veuillez renseigner le Nom de scène de l’artiste.');
    if (!artistBirthDate.trim()) return setErrorMsg('Veuillez sélectionner la date de naissance de l’artiste.');
    if (!artistPhone.trim()) return setErrorMsg('Veuillez renseigner le téléphone de l’artiste.');
    if (!emailRegex.test(artistEmail.trim())) {
      return setErrorMsg('Veuillez saisir une adresse e-mail valide pour l’artiste.');
    }
    if (!artistTxNum.trim()) return setErrorMsg('Veuillez renseigner le numéro ou compte de transaction de l’artiste.');
    if (artistPayoutChoice !== 'direct' && artistPayoutChoice !== 'scheduled') {
      return setErrorMsg(
        'Veuillez choisir si vous souhaitez un paiement direct sur chaque vente (Oui) ou un transfert programmé par montant (Non).'
      );
    }
    const cleanScheduledAmount = Math.round(Number(scheduledPayoutAmountFcfa) || 0);
    if (artistPayoutChoice === 'scheduled' && cleanScheduledAmount < MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA) {
      return setErrorMsg(
        `Veuillez indiquer un montant seuil d’au moins ${MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA.toLocaleString('fr-FR')} FCFA pour le transfert programmé.`
      );
    }

    if (!prodLastName.trim()) return setErrorMsg('Veuillez renseigner le Nom du producteur.');
    if (!prodFirstName.trim()) return setErrorMsg('Veuillez renseigner le Prénom du producteur.');
    if (!prodCompanyName.trim()) return setErrorMsg('Veuillez renseigner le Nom de la production.');
    if (!prodBirthDate.trim()) return setErrorMsg('Veuillez sélectionner la date de naissance du producteur.');
    if (!prodPhone.trim()) return setErrorMsg('Veuillez renseigner le téléphone de la production.');
    if (!emailRegex.test(prodEmail.trim())) {
      return setErrorMsg('Veuillez saisir une adresse e-mail valide pour la production.');
    }
    if (!prodTxNum.trim()) return setErrorMsg('Veuillez renseigner le numéro ou compte de transaction de la production.');

    const nowIso = new Date().toISOString();
    const finalRightsDecl: PyramideRightsDeclaration = {
      ...rightsDraft,
      submitted_at: nowIso,
      status: 'pending_review',
      work: {
        ...rightsDraft.work,
        title: rightsDraft.work.title.trim() || artistStageName.trim() || 'Catalogue artiste',
      },
      signatures: {
        ...rightsDraft.signatures,
        declarant_certified: true,
        declarant_signed_at: nowIso,
      },
    };
    const declErrors = validateRightsDeclaration(finalRightsDecl);
    if (!isSuperAdmin && declErrors.length > 0) {
      return setErrorMsg(
        `Contrat d’adhésion incomplet : ${declErrors.join(' ')}`
      );
    }
    const contractCompleted = !isSuperAdmin ? true : declErrors.length === 0;

    const effectiveRegime = contractCompleted ? finalRightsDecl.artist_regime : artistRegime;
    const effectiveHasManager = contractCompleted
      ? Boolean(finalRightsDecl.splits.has_manager)
      : hasManager;
    const effectiveHasPublisher = contractCompleted
      ? Boolean(finalRightsDecl.splits.has_publisher)
      : hasPublisher;
    const effectiveHasFeaturing = contractCompleted
      ? Boolean(finalRightsDecl.splits.has_featuring)
      : hasFeaturing;

    const computedSplit = computeArtistRegimeSplits({
      regime: effectiveRegime,
      hasManager: effectiveHasManager,
      hasPublisher: effectiveHasPublisher,
      hasFeaturing: effectiveHasFeaturing,
    });
    const fixedArtistPct = computedSplit.artistPct;
    const prodSharePct = Math.max(0, 100 - fixedArtistPct);
    const resolvedPayoutMode: ArtistPayoutMode = artistPayoutChoice;
    const resolvedThresholdFcfa = resolvedPayoutMode === 'scheduled' ? cleanScheduledAmount : 0;

    const artistId = sanitizeId(`art_${firebaseUser.uid.slice(0, 12)}_${Date.now()}`);
    const autoExpiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    setBusy(true);
    try {
      await setDoc(doc(db, 'artistPages', artistId), {
        id: artistId,
        ownerId: firebaseUser.uid,
        stageName: artistStageName.trim(),
        genre: artistGenre,
        country: artistCountry,
        bio: '',
        photoUrl: userProfile.photoUrl || '',
        bannerUrl: '',
        accentColor: '#FF6600',
        secondaryColor: '#A67B5B',
        designThemeId: '',
        designThemeMode: 'night',
        productionName: prodCompanyName.trim(),
        artistTransactionNumber: artistTxNum.trim(),
        productionTransactionNumber: prodTxNum.trim(),
        artistPayoutChannel,
        productionPayoutChannel: prodPayoutChannel,
        payoutMode: resolvedPayoutMode,
        scheduledPayoutAmountFcfa: resolvedThresholdFcfa,
        artistSharePercent: fixedArtistPct,
        productionSharePercent: prodSharePct,
        artistRegime: effectiveRegime,
        hasManager: effectiveHasManager,
        hasPublisher: effectiveHasPublisher,
        hasFeaturing: effectiveHasFeaturing,
        splitBreakdown: computedSplit,
        isCertified: hasFullPreLaunchAccess,
        certificationStatus: hasFullPreLaunchAccess ? 'approved' : 'none',
        eligibilityStatus: hasFullPreLaunchAccess ? 'approved' : 'pending',
        subscriptionPlan: hasFullPreLaunchAccess ? '12m' : 'none',
        subscriptionExpiresAt: hasFullPreLaunchAccess ? autoExpiresAt : null,
        streamsCount: 0,
        salesCount: 0,
        viewsCount: 0,
        likesCount: 0,
        followersCount: 0,
        rightsDeclarationCompleted: contractCompleted,
        rightsDeclarationRef: contractCompleted ? finalRightsDecl.dossier_ref : '',
        copyrightContractAccepted: contractCompleted,
        copyrightContractAcceptedAt: contractCompleted ? nowIso : '',
        copyrightContractSignature: contractCompleted ? finalRightsDecl.declarant.legal_name.trim() : '',
        copyrightIdType: finalRightsDecl.declarant.id_type,
        copyrightIdNumber: contractCompleted ? finalRightsDecl.declarant.id_number.trim() : '',
        pyramidePartnerActive: false,
        pyramideFeePercent: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'artistPages', artistId, 'legal', 'contract'), {
        artistId,
        ownerId: firebaseUser.uid,
        artistLastName: artistLastName.trim(),
        artistFirstName: artistFirstName.trim(),
        artistStageName: artistStageName.trim(),
        artistBirthDate,
        artistGenre,
        artistPhone: artistPhone.trim(),
        artistEmail: artistEmail.trim(),
        artistTransactionNumber: artistTxNum.trim(),
        artistPayoutChannel,
        payoutMode: resolvedPayoutMode,
        scheduledPayoutAmountFcfa: resolvedThresholdFcfa,
        artistSharePercent: fixedArtistPct,
        artistRegime: effectiveRegime,
        hasManager: effectiveHasManager,
        hasPublisher: effectiveHasPublisher,
        hasFeaturing: effectiveHasFeaturing,
        splitBreakdown: computedSplit,
        prodLastName: prodLastName.trim(),
        prodFirstName: prodFirstName.trim(),
        prodCompanyName: prodCompanyName.trim(),
        prodBirthDate,
        prodPhone: prodPhone.trim(),
        prodEmail: prodEmail.trim(),
        prodTransactionNumber: prodTxNum.trim(),
        prodPayoutChannel,
        prodSharePercent: prodSharePct,
        copyrightContractAccepted: contractCompleted,
        copyrightContractAcceptedAt: contractCompleted ? nowIso : '',
        copyrightContractSignature: contractCompleted ? finalRightsDecl.declarant.legal_name.trim() : '',
        copyrightIdType: finalRightsDecl.declarant.id_type,
        copyrightIdNumber: contractCompleted ? finalRightsDecl.declarant.id_number.trim() : '',
        copyrightGuaranteesAccepted: contractCompleted,
        pyramidePartnerActive: false,
        pyramideFeePercent: 0,
        updatedAt: serverTimestamp(),
      });

      if (contractCompleted) {
        await setDoc(
          doc(db, 'artistPages', artistId, 'rightsDeclarations', finalRightsDecl.dossier_ref),
          {
            ...finalRightsDecl,
            artistId,
            ownerId: firebaseUser.uid,
            artistName: artistStageName.trim(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
      }

      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        accountType: 'artist',
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      const createdLock: DevicePageLock = {
        pageId: artistId,
        pageType: 'artist',
        ownerId: firebaseUser.uid,
        pageName: artistStageName.trim(),
      };
      writeDevicePageLock(createdLock);
      setDevicePageLock(createdLock);

      setStatusMsg(
        hasFullPreLaunchAccess
          ? 'Page Artiste, contrat et validation pré-lancement activés ! Vous pouvez dès maintenant ajouter vos œuvres et tester l’application.'
          : `Page Artiste et contrat légal enregistrés ! En attente de validation d’éligibilité par ${ADMIN_DISPLAY_NAME}.`
      );
      await refreshUserData();
    } catch (err) {
      const details = err instanceof Error ? err.message : 'Erreur réseau ou permissions Firestore.';
      setErrorMsg(`Impossible de créer la Page Artiste : ${details}`);
      handleFirestoreError(err, OperationType.CREATE, `artistPages/${artistId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleActivateTestAccess = async (pageType: 'artist' | 'organizer') => {
    if (!hasFullPreLaunchAccess) return;
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (pageType === 'artist' && activeArtist) {
        await updateDoc(doc(db, 'artistPages', activeArtist.id), {
          eligibilityStatus: 'approved',
          isCertified: true,
          certificationStatus: 'approved',
          subscriptionPlan: activeArtist.subscriptionPlan === 'none' ? '12m' : activeArtist.subscriptionPlan,
          subscriptionExpiresAt:
            activeArtist.subscriptionPlan !== 'none' && activeArtist.subscriptionExpiresAt
              ? activeArtist.subscriptionExpiresAt
              : expiresAt,
          updatedAt: serverTimestamp(),
        });
        setStatusMsg('Accès test complet activé pour votre Page Artiste (Éligibilité, Certification & Abonnement 12 mois).');
      } else if (pageType === 'organizer' && activeOrganizer) {
        await updateDoc(doc(db, 'organizerPages', activeOrganizer.id), {
          eligibilityStatus: 'approved',
          isCertified: true,
          certificationStatus: 'approved',
          subscriptionPlan: activeOrganizer.subscriptionPlan === 'none' ? '12m' : activeOrganizer.subscriptionPlan,
          subscriptionExpiresAt:
            activeOrganizer.subscriptionPlan !== 'none' && activeOrganizer.subscriptionExpiresAt
              ? activeOrganizer.subscriptionExpiresAt
              : expiresAt,
          updatedAt: serverTimestamp(),
        });
        setStatusMsg('Accès test complet activé pour votre Page Organisateur (Éligibilité, Certification & Abonnement 12 mois).');
      }
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `activateTestAccess/${pageType}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteArtistPage = async () => {
    if (!activeArtist) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const [postsSnap, storiesSnap, changesSnap, fansSnap, worksSnap] = await Promise.all([
        getDocs(collection(db, 'artistPages', activeArtist.id, 'posts')),
        getDocs(collection(db, 'artistPages', activeArtist.id, 'stories')),
        getDocs(collection(db, 'artistPages', activeArtist.id, 'productionChanges')),
        getDocs(collection(db, 'artistPages', activeArtist.id, 'fans')),
        getDocs(query(collection(db, 'works'), where('artistId', '==', activeArtist.id))),
      ]);

      for (const postDoc of postsSnap.docs) {
        try {
          const commentsSnap = await getDocs(
            collection(db, 'artistPages', activeArtist.id, 'posts', postDoc.id, 'comments')
          );
          await Promise.all(commentsSnap.docs.map((c) => deleteDoc(c.ref).catch(() => {})));
        } catch {
          // ignore if comments cannot be listed/deleted
        }
        await deleteDoc(postDoc.ref);
      }

      await Promise.all([
        ...storiesSnap.docs.map((d) => deleteDoc(d.ref)),
        ...changesSnap.docs.map((d) => deleteDoc(d.ref)),
        ...fansSnap.docs.map((d) => deleteDoc(d.ref)),
        ...worksSnap.docs.map((d) => deleteDoc(d.ref)),
        deleteDoc(doc(db, 'artistPages', activeArtist.id, 'legal', 'contract')).catch(() => {}),
      ]);

      await deleteDoc(doc(db, 'artistPages', activeArtist.id));

      const remainingArtistsCount = myArtistPages.filter((a) => a.id !== activeArtist.id).length;
      const nextAccountType =
        remainingArtistsCount > 0 ? 'artist' : myOrganizerPages.length > 0 ? 'organizer' : 'fan';
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        accountType: nextAccountType,
        updatedAt: serverTimestamp(),
      });

      writeDevicePageLock(null);
      setDevicePageLock(null);
      setConfirmDeleteArtist(false);
      setStatusMsg('Votre Page Artiste et toutes ses publications associées ont été supprimées.');
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `artistPages/${activeArtist.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrganizerPage = async () => {
    if (!activeOrganizer) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const annSnap = await getDocs(
        collection(db, 'organizerPages', activeOrganizer.id, 'announcements')
      );
      await Promise.all(annSnap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'organizerPages', activeOrganizer.id));

      const remainingOrgsCount = myOrganizerPages.filter((o) => o.id !== activeOrganizer.id).length;
      const nextAccountType =
        myArtistPages.length > 0 ? 'artist' : remainingOrgsCount > 0 ? 'organizer' : 'fan';
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        accountType: nextAccountType,
        updatedAt: serverTimestamp(),
      });

      writeDevicePageLock(null);
      setDevicePageLock(null);
      setConfirmDeleteOrganizer(false);
      setStatusMsg('Votre Page Organisateur et ses annonces ont été supprimées.');
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `organizerPages/${activeOrganizer.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePayArtistSubscription = async () => {
    if (!activeArtist || subLockRef.current) return;
    const sig = `${activeArtist.id}::${selectedPlan}::${subOperator}`;
    if (!artistSubKeyRef.current || artistSubKeyRef.current.sig !== sig) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      artistSubKeyRef.current = {
        sig,
        key: `sub_${firebaseUser.uid.slice(0, 8)}_${rand}`,
      };
    }
    const idempotencyKey = artistSubKeyRef.current.key;
    const startedAt = performance.now();

    subLockRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setArtistSubFeedback({
      phase: 'processing',
      message: `Validation et signature de votre abonnement ${selectedPlan}...`,
    });
    try {
      const res = await fetch('/api/subscriptions/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: firebaseUser.uid,
          planId: selectedPlan,
          isCertified: activeArtist.isCertified,
          operator: subOperator,
          displayCurrency: creatorCurrency,
          pageType: 'artist',
          idempotencyKey,
        }),
      });
      const quote = await res.json();
      if (!res.ok) throw new Error(quote.error || 'Échec du paiement d’abonnement.');
      const txId = sanitizeId(`sub_${quote.referenceCode}`);

      await Promise.all([
        setDoc(doc(db, 'transactions', txId), {
          buyerUid: firebaseUser.uid,
          txType: 'artist_subscription',
          operator: subOperator,
          grossAmountFcfa: quote.finalPriceFcfa,
          operatorFeeFcfa: 0,
          operatorFeePercent: 0,
          groupedDiscountApplied: false,
          artistId: activeArtist.id,
          artistOwnerId: firebaseUser.uid,
          appRevenueFcfa: quote.finalPriceFcfa,
          referenceCode: quote.referenceCode,
          integritySeal: quote.integritySeal || '',
          itemsCount: 1,
          displayCurrency: creatorCurrency,
          gatewayProvider: String(quote.gatewayProvider || OPERATOR_LABELS[subOperator]).slice(0, 80),
          status: 'completed',
          createdAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'artistPages', activeArtist.id), {
          subscriptionPlan: selectedPlan,
          subscriptionExpiresAt: quote.expiresAt,
          updatedAt: serverTimestamp(),
        }),
      ]);

      artistSubKeyRef.current = null;
      const elapsedMs = Math.round(performance.now() - startedAt);
      const okMsg = `Abonnement ${selectedPlan} activé via ${OPERATOR_LABELS[subOperator]} (${formatZoneAmount(quote.finalPriceFcfa, creatorCurrency)}${creatorCurrency !== 'XOF' ? ` · ${formatFcfa(quote.finalPriceFcfa)}` : ''}).`;
      setStatusMsg(`${okMsg} Référence : ${quote.referenceCode}.`);
      setArtistSubFeedback({
        phase: 'success',
        message: okMsg,
        referenceCode: quote.referenceCode,
        integritySeal: quote.integritySeal || '',
        deduplicated: Boolean(quote.deduplicated),
        elapsedMs,
        externalCheckoutUrl:
          typeof quote.externalCheckoutUrl === 'string' ? quote.externalCheckoutUrl : undefined,
        gatewayMode: quote.gatewayMode,
      });
      await refreshUserData();
    } catch (err) {
      setArtistSubFeedback({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Échec du paiement d’abonnement.',
      });
      handleFirestoreError(err, OperationType.WRITE, `artistPages/${activeArtist.id}`);
    } finally {
      subLockRef.current = false;
      setBusy(false);
    }
  };

  const handleRequestCertification = async () => {
    if (!activeArtist) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'artistPages', activeArtist.id), {
        certificationStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Demande de badge Certification transmise à ${ADMIN_DISPLAY_NAME}.`);
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${activeArtist.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOrganizerCertification = async () => {
    if (!activeOrganizer) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'organizerPages', activeOrganizer.id), {
        certificationStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Demande de badge Certification Organisateur / Société transmise à ${ADMIN_DISPLAY_NAME}.`);
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizerPages/${activeOrganizer.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProductionChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtist || !artistContract) return;
    setBusy(true);
    const currentSplit = computeArtistRegimeSplits({
      regime: activeArtist.artistRegime || 'label',
      hasManager: activeArtist.hasManager ?? true,
      hasPublisher: activeArtist.hasPublisher ?? false,
      hasFeaturing: activeArtist.hasFeaturing ?? false,
    });
    const fixedArtistPct = activeArtist.artistSharePercent ?? currentSplit.artistPct;
    const newProdSharePct = Math.max(0, 100 - fixedArtistPct);
    const changeId = sanitizeId(`chg_${Date.now()}`);
    try {
      await setDoc(doc(db, 'artistPages', activeArtist.id, 'productionChanges', changeId), {
        artistId: activeArtist.id,
        ownerId: firebaseUser.uid,
        previousProductionName: activeArtist.productionName,
        newProdLastName: newProdLastName.trim(),
        newProdFirstName: newProdFirstName.trim(),
        newProdCompanyName: newProdCompany.trim(),
        newProdBirthDate,
        newProdPhone: newProdPhone.trim(),
        newProdEmail: newProdEmail.trim(),
        newProdTransactionNumber: newProdTxNum.trim(),
        newArtistSharePercent: fixedArtistPct,
        newProdSharePercent: newProdSharePct,
        reason: changeReason.trim(),
        status: 'approved',
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'artistPages', activeArtist.id), {
        productionName: newProdCompany.trim(),
        productionTransactionNumber: newProdTxNum.trim(),
        productionPayoutChannel: newProdPayoutChannel,
        artistSharePercent: fixedArtistPct,
        productionSharePercent: newProdSharePct,
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'artistPages', activeArtist.id, 'legal', 'contract'), {
        ...artistContract,
        artistSharePercent: fixedArtistPct,
        prodLastName: newProdLastName.trim(),
        prodFirstName: newProdFirstName.trim(),
        prodCompanyName: newProdCompany.trim(),
        prodBirthDate: newProdBirthDate,
        prodPhone: newProdPhone.trim(),
        prodEmail: newProdEmail.trim(),
        prodTransactionNumber: newProdTxNum.trim(),
        prodPayoutChannel: newProdPayoutChannel,
        prodSharePercent: newProdSharePct,
        updatedAt: serverTimestamp(),
      });

      setShowProdChange(false);
      setStatusMsg('Changement de maison de production enregistré et appliqué aux futurs paiements.');
      await refreshUserData();
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `artistPages/${activeArtist.id}/productionChanges/${changeId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleArtistPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadLocalMediaFile(file);
      setEditArtistPhotoUrl(uploaded.mediaUrl);
      setStatusMsg('Photo de la Page Artiste importée. Cliquez sur « Enregistrer » pour valider.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Impossible d'importer l'image.");
    } finally {
      setBusy(false);
    }
  };

  const handleArtistBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadLocalMediaFile(file);
      setEditArtistBannerUrl(uploaded.mediaUrl);
      setStatusMsg('Bannière importée. Cliquez sur « Enregistrer » pour appliquer sur votre Page Artiste.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Impossible d'importer la bannière.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveArtistEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtist) return;
    if (!editStageName.trim() || !editArtistTxNum.trim()) {
      setErrorMsg('Le nom de scène et le numéro de transaction Artiste sont obligatoires.');
      return;
    }
    const safeAccent = /^#[0-9A-Fa-f]{6}$/.test(editArtistAccentColor)
      ? editArtistAccentColor
      : '#FF6600';
    const safeSecondary = /^#[0-9A-Fa-f]{6}$/.test(editArtistSecondaryColor)
      ? editArtistSecondaryColor
      : '#A67B5B';
    const nextThreshold =
      editArtistPayoutMode === 'scheduled'
        ? Math.max(MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA, Math.round(Number(editScheduledPayoutAmountFcfa) || 0))
        : 0;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateDoc(doc(db, 'artistPages', activeArtist.id), {
        stageName: editStageName.trim().slice(0, 100),
        genre: editArtistGenre,
        country: editArtistCountry,
        artistTransactionNumber: editArtistTxNum.trim().slice(0, 80),
        payoutMode: editArtistPayoutMode,
        scheduledPayoutAmountFcfa: nextThreshold,
        bio: editArtistBio.trim().slice(0, 800),
        photoUrl: editArtistPhotoUrl,
        bannerUrl: editArtistBannerUrl,
        accentColor: safeAccent,
        secondaryColor: safeSecondary,
        designThemeId: editArtistDesignTheme,
        designThemeMode: editArtistDesignThemeMode,
        designYear: CURRENT_DESIGN_SEASON_YEAR,
        updatedAt: serverTimestamp(),
      });
      setShowEditArtist(false);
      setStatusMsg('Paramètres, bannière, thème et mode de versement de votre Page Artiste mis à jour.');
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${activeArtist.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleStartEditWork = (w: MusicalWork) => {
    setEditingWorkId(w.id);
    setEditWorkTitle(w.title);
    setEditWorkProjectName(w.projectName || w.title);
    setEditWorkProjectGenre((w.projectGenre as ProjectGenre) || 'Mix Projet');
    setEditWorkTxNumber(w.transactionNumber || '');
    setEditWorkLyrics(w.lyrics || '');
    setEditWorkTrackLyrics(
      w.tracks && w.tracks.length > 0 ? w.tracks.map((t) => t.lyrics || '') : []
    );
    setEditWorkPrice(w.priceFcfa);
    setNewTrackTitleInput('');
  };

  const handleSaveWorkEdit = async (w: MusicalWork) => {
    if (!activeArtist) return;
    if (!editWorkTitle.trim()) {
      setErrorMsg("Le titre de l'œuvre ne peut pas être vide.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const canEditPrice =
      activeArtist.isCertified || w.workType === 'mixtape' || w.workType === 'album';
    const nextPrice = canEditPrice
      ? Math.max(MIN_WORK_PRICE_FCFA, Math.round(editWorkPrice))
      : STANDARD_WORK_PRICES_FCFA[w.workType];
    try {
      const updatePayload: Record<string, unknown> = {
        title: editWorkTitle.trim().slice(0, 160),
        projectName: (editWorkProjectName.trim() || editWorkTitle.trim()).slice(0, 160),
        projectGenre: editWorkProjectGenre,
        transactionNumber: (
          editWorkTxNumber.trim() ||
          w.transactionNumber ||
          activeArtist.productionTransactionNumber ||
          activeArtist.artistTransactionNumber
        ).slice(0, 80),
        lyrics: editWorkLyrics.trim().slice(0, 12000),
        priceFcfa: nextPrice,
        updatedAt: serverTimestamp(),
      };
      if (w.tracks && w.tracks.length > 0) {
        const updatedTracks = w.tracks.map((trk, idx) => ({
          ...trk,
          lyrics: (editWorkTrackLyrics[idx] || '').trim().slice(0, 6000),
        }));
        updatePayload.tracks = updatedTracks;
        if (!editWorkLyrics.trim()) {
          updatePayload.lyrics = updatedTracks[0]?.lyrics || '';
        }
      }
      await updateDoc(doc(db, 'works', w.id), updatePayload);
      setEditingWorkId(null);
      setStatusMsg('Œuvre mise à jour dans la Boutique.');
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `works/${w.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddTrackToWork = async (w: MusicalWork, file: File) => {
    if (!activeArtist || !file) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      setWorkUploadStatus(`Ajout de la piste "${file.name}"...`);
      const uploaded = await uploadLocalMediaFile(file, {
        fastUpload: true,
        onProgress: (pct) => {
          setWorkUploadStatus(`Ajout piste (${pct}%)...`);
        },
      });
      const existingTracks: WorkTrackItem[] = w.tracks ? [...w.tracks] : [];
      const nextTrack: WorkTrackItem = {
        trackNumber: existingTracks.length + 1,
        title: (newTrackTitleInput.trim() || file.name.replace(/\.[^/.]+$/, '')).slice(0, 140),
        audioUrl: uploaded.mediaUrl,
        ...(uploaded.backupUrl ? { backupAudioUrl: uploaded.backupUrl } : {}),
        coverUrl: w.coverUrl,
        sizeBytes: Math.max(1024, uploaded.sizeBytes),
        lyrics: '',
      };
      const updatedTracks = [...existingTracks, nextTrack];
      const nextSizeBytes = Math.max(1024, (w.sizeBytes || 0) + nextTrack.sizeBytes);
      await updateDoc(doc(db, 'works', w.id), {
        tracks: updatedTracks,
        sizeBytes: nextSizeBytes,
        updatedAt: serverTimestamp(),
      });
      setEditWorkTrackLyrics((prev) => [...prev, '']);
      setNewTrackTitleInput('');
      setWorkUploadStatus(null);
      setStatusMsg(`Piste « ${nextTrack.title} » ajoutée au projet « ${w.title} ».`);
      await loadCreatorDetails();
    } catch (err) {
      setWorkUploadStatus(null);
      setErrorMsg(err instanceof Error ? err.message : "Impossible d'ajouter ce titre.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveTrackFromWork = async (w: MusicalWork, trackIdx: number) => {
    if (!activeArtist || !w.tracks) return;
    if (w.tracks.length <= 1) {
      setErrorMsg('Un projet doit conserver au moins 1 titre.');
      return;
    }
    const target = w.tracks[trackIdx];
    const remaining = w.tracks
      .filter((_, idx) => idx !== trackIdx)
      .map((trk, i) => ({ ...trk, trackNumber: i + 1 }));
    const nextSizeBytes = Math.max(1024, (w.sizeBytes || 0) - (target?.sizeBytes || 0));
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updatePayload: Record<string, unknown> = {
        tracks: remaining,
        sizeBytes: nextSizeBytes,
        updatedAt: serverTimestamp(),
      };
      if (trackIdx === 0 && remaining[0]) {
        updatePayload.mediaSourceUrl = remaining[0].audioUrl;
        updatePayload.backupMediaSourceUrl = remaining[0].backupAudioUrl || '';
      }
      await updateDoc(doc(db, 'works', w.id), updatePayload);
      setEditWorkTrackLyrics((prev) => prev.filter((_, idx) => idx !== trackIdx));
      setStatusMsg(`Piste « ${target?.title || ''} » retirée de « ${w.title} ».`);
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `works/${w.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSelfieVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSelfie(true);
    setErrorMsg(null);
    try {
      const dur = await getVideoDurationSeconds(file).catch(() => 0);
      setSelfieVideoDuration(dur);
      const uploaded = await uploadLocalMediaFile(file, {
        fastUpload: true,
        onProgress: (pct) => setWorkUploadStatus(`Envoi selfie vidéo (${pct}%)...`),
      });
      setSelfieVideoUrlInput(uploaded.mediaUrl);
      setWorkUploadStatus(null);
      setStatusMsg(
        `Selfie vidéo chargé${dur > 0 ? ` (${Math.round(dur)}s)` : ''}. Cliquez sur « Soumettre ma preuve d'authenticité ».`
      );
    } catch (err) {
      setWorkUploadStatus(null);
      setErrorMsg(err instanceof Error ? err.message : "Échec de l'envoi du selfie vidéo.");
    } finally {
      setUploadingSelfie(false);
    }
  };

  const handleSaveAuthenticityProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtist) return;
    if (!cniNumberInput.trim() && !selfieVideoUrlInput.trim() && !authenticityEmailInput.trim()) {
      setErrorMsg('Renseignez au moins un numéro CNI, un selfie vidéo 30s ou un courriel de confirmation.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateDoc(doc(db, 'artistPages', activeArtist.id), {
        cniNumber: cniNumberInput.trim().slice(0, 60),
        selfieVideoUrl: selfieVideoUrlInput.trim(),
        authenticityEmail: authenticityEmailInput.trim().slice(0, 120),
        emailConfirmed: Boolean(emailConfirmedInput || firebaseUser?.emailVerified),
        authenticityStatus: 'pending',
        authenticitySubmittedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      setStatusMsg("Preuve d'authenticité envoyée à PY bLOOd pour vérification.");
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${activeArtist.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceWorkMedia = async (w: MusicalWork, file: File) => {
    if (!activeArtist || !file) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      setWorkUploadStatus(`Remplacement du fichier "${file.name}"...`);
      const uploaded = await uploadLocalMediaFile(file, {
        fastUpload: w.workType !== 'clip',
        onProgress: (pct) => {
          setWorkUploadStatus(`Remplacement média (${pct}%)...`);
        },
      });
      await updateDoc(doc(db, 'works', w.id), {
        mediaSourceUrl: uploaded.mediaUrl,
        backupMediaSourceUrl: uploaded.backupUrl || '',
        sizeBytes: Math.max(1024, uploaded.sizeBytes),
        updatedAt: serverTimestamp(),
      });
      setWorkUploadStatus(null);
      setStatusMsg(`Fichier média remplacé avec succès pour « ${w.title} ».`);
      await loadCreatorDetails();
    } catch (err) {
      setWorkUploadStatus(null);
      setErrorMsg(err instanceof Error ? err.message : 'Échec du remplacement du fichier.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEditPost = (p: ArtistPost) => {
    setEditingPostId(p.id);
    setEditPostTitle(p.title);
    setEditPostContent(p.content || '');
  };

  const handleSavePostEdit = async (p: ArtistPost) => {
    if (!activeArtist) return;
    if (!editPostTitle.trim()) {
      setErrorMsg('Le titre de la publication est obligatoire.');
      return;
    }
    if (p.mediaType === 'text' && !editPostContent.trim()) {
      setErrorMsg('Le message texte de la publication est obligatoire.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateDoc(doc(db, 'artistPages', activeArtist.id, 'posts', p.id), {
        title: editPostTitle.trim().slice(0, 160),
        content: editPostContent.trim().slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
      setEditingPostId(null);
      setStatusMsg('Publication mise à jour sur le Fil Actu.');
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${activeArtist.id}/posts/${p.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleOrganizerPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadLocalMediaFile(file);
      setEditOrgPhotoUrl(uploaded.mediaUrl);
      setStatusMsg('Logo de la Page Organisateur importé. Cliquez sur « Enregistrer » pour valider.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Impossible d'importer l'image.");
    } finally {
      setBusy(false);
    }
  };

  const handleOrganizerBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadLocalMediaFile(file);
      setEditOrgBannerUrl(uploaded.mediaUrl);
      setStatusMsg('Bannière importée. Cliquez sur « Enregistrer » pour appliquer sur votre Page Organisateur.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Impossible d'importer la bannière.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOrganizerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrganizer) return;
    if (!editOrgName.trim()) {
      setErrorMsg("Le nom de l'organisation est obligatoire.");
      return;
    }
    const safeAccent = /^#[0-9A-Fa-f]{6}$/.test(editOrgAccentColor)
      ? editOrgAccentColor
      : '#FF6600';
    const safeSecondary = /^#[0-9A-Fa-f]{6}$/.test(editOrgSecondaryColor)
      ? editOrgSecondaryColor
      : '#A67B5B';
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateDoc(doc(db, 'organizerPages', activeOrganizer.id), {
        organizationName: editOrgName.trim().slice(0, 120),
        pageCategory: editOrgCategory,
        country: editOrgCountry,
        description: editOrgDesc.trim().slice(0, 800),
        photoUrl: editOrgPhotoUrl,
        bannerUrl: editOrgBannerUrl,
        accentColor: safeAccent,
        secondaryColor: safeSecondary,
        designThemeId: editOrgDesignTheme,
        designThemeMode: editOrgDesignThemeMode,
        designYear: CURRENT_DESIGN_SEASON_YEAR,
        updatedAt: serverTimestamp(),
      });
      setShowEditOrganizer(false);
      setStatusMsg('Design, bannière, thème annuel et informations de votre Page Organisateur / Société mis à jour.');
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizerPages/${activeOrganizer.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePublishWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtist) return;
    if (!isSuperAdmin && !activeArtist.rightsDeclarationCompleted) {
      setErrorMsg(
        "Formalité obligatoire : veuillez d'abord renseigner et valider le Contrat d’adhésion et de droits d’auteur avant de publier."
      );
      return;
    }
    if (activeArtist.subscriptionPlan === 'none' && !activeArtist.pyramidePartnerActive && !hasFullPreLaunchAccess) {
      setErrorMsg("Veuillez souscrire à un abonnement de Page Artiste avant de publier des œuvres.");
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);

    if (workType === 'single' || workType === 'clip') {
      if (!singleMediaFile) {
        setErrorMsg(
          workType === 'single'
            ? 'Veuillez ajouter le fichier audio du Single depuis votre appareil.'
            : 'Veuillez ajouter le fichier vidéo du Clip depuis votre appareil.'
        );
        return;
      }
      if (!singleCoverFile) {
        setErrorMsg('Veuillez ajouter une image cover depuis votre galerie ou stockage.');
        return;
      }
    } else {
      if (trackSlots.length < 1) {
        setErrorMsg(
          workType === 'mixtape'
            ? 'Veuillez ajouter au moins 1 fichier audio pour publier votre Mix Projet.'
            : 'Veuillez ajouter au moins 1 fichier audio pour publier votre Album.'
        );
        return;
      }
      if (!singleCoverFile) {
        setErrorMsg(
          workType === 'mixtape'
            ? 'Veuillez ajouter 1 seule cover image unique pour tout le Mix Projet.'
            : 'Veuillez ajouter 1 seule cover image unique pour tout l’Album.'
        );
        return;
      }
      const missingTitle = trackSlots.find((s) => !s.audioFile || !s.title.trim());
      if (missingTitle) {
        setErrorMsg('Chaque piste du Mix Projet / Album doit avoir un fichier audio et un titre.');
        return;
      }
    }

    setBusy(true);
    const workId = sanitizeId(`wrk_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`);
    try {
      let coverUrl = '';
      let mediaSourceUrl = '';
      let backupMediaSourceUrl = '';
      let totalSizeBytes = 0;
      let tracks: WorkTrackItem[] | undefined;

      if (workType === 'single' || workType === 'clip') {
        const label = workType === 'clip' ? 'Vidéo' : 'Audio';
        setWorkUploadStatus(`Envoi ${label.toLowerCase()} (1%)...`);
        const mediaRes = await uploadLocalMediaFile(singleMediaFile!, {
          fastUpload: workType !== 'clip',
          onProgress: (pct, stage) => {
            setWorkUploadStatus(
              stage === 'optimizing'
                ? `Finalisation rapide (${pct}%)...`
                : `Envoi ${label.toLowerCase()} (${pct}%)...`
            );
          },
        });
        setWorkUploadStatus('Envoi de la cover...');
        const coverRes = await uploadLocalMediaFile(singleCoverFile!, { fastUpload: true });
        mediaSourceUrl = mediaRes.mediaUrl;
        backupMediaSourceUrl = mediaRes.backupUrl || '';
        coverUrl = coverRes.mediaUrl;
        totalSizeBytes = mediaRes.sizeBytes + coverRes.sizeBytes;
      } else {
        setWorkUploadStatus(
          workType === 'mixtape'
            ? 'Envoi de la cover unique du Mix Projet...'
            : 'Envoi de la cover unique de l’Album...'
        );
        const sharedCoverRes = await uploadLocalMediaFile(singleCoverFile!, { fastUpload: true });
        coverUrl = sharedCoverRes.mediaUrl;
        totalSizeBytes += sharedCoverRes.sizeBytes;

        // Upload parallèle par lots de 3 pistes avec fastUpload + 1 nouvel essai automatique par piste
        const totalTracks = trackSlots.length;
        const uploadedResults: Array<WorkTrackItem | null> = new Array(totalTracks).fill(null);
        let completedCount = 0;
        const CONCURRENCY = 3;
        let nextIndex = 0;

        const uploadWorker = async () => {
          while (nextIndex < totalTracks) {
            const idx = nextIndex;
            nextIndex += 1;
            const slot = trackSlots[idx];
            setWorkUploadStatus(
              `Envoi rapide des pistes (${completedCount}/${totalTracks} prêtes) — piste ${idx + 1}...`
            );
            let audioRes;
            try {
              audioRes = await uploadLocalMediaFile(slot.audioFile, {
                fastUpload: true,
                onProgress: (pct) => {
                  if (pct % 20 === 0 || pct >= 95) {
                    setWorkUploadStatus(
                      `Envoi rapide (${completedCount}/${totalTracks} prêtes) · piste ${idx + 1} (${pct}%)`
                    );
                  }
                },
              });
            } catch {
              setWorkUploadStatus(
                `Nouvelle tentative pour la piste ${idx + 1}/${totalTracks}...`
              );
              audioRes = await uploadLocalMediaFile(slot.audioFile, { fastUpload: true });
            }
            totalSizeBytes += audioRes.sizeBytes;
            const trackItem: WorkTrackItem = {
              trackNumber: idx + 1,
              title: slot.title.trim(),
              audioUrl: audioRes.mediaUrl,
              coverUrl: sharedCoverRes.mediaUrl,
              sizeBytes: audioRes.sizeBytes,
              lyrics: slot.lyrics.trim().slice(0, 4000),
            };
            if (audioRes.backupUrl) {
              trackItem.backupAudioUrl = audioRes.backupUrl;
            }
            uploadedResults[idx] = trackItem;
            completedCount += 1;
            setWorkUploadStatus(
              `Pistes prêtes : ${completedCount}/${totalTracks}`
            );
          }
        };

        await Promise.all(
          Array.from({ length: Math.min(CONCURRENCY, totalTracks) }, () => uploadWorker())
        );

        const uploadedTracks = uploadedResults.filter((t): t is WorkTrackItem => t !== null);
        tracks = uploadedTracks;
        mediaSourceUrl = uploadedTracks[0].audioUrl;
        backupMediaSourceUrl = uploadedTracks[0].backupAudioUrl || '';
      }

      const payload: Record<string, unknown> = {
        id: workId,
        artistId: activeArtist.id,
        ownerId: firebaseUser.uid,
        artistName: activeArtist.stageName,
        productionName: activeArtist.productionName,
        title: workTitle.trim(),
        projectName: (workProjectName.trim() || workTitle.trim()).slice(0, 160),
        projectGenre: workType === 'clip' ? '' : workProjectGenre,
        workType,
        genre: activeArtist.genre,
        country: activeArtist.country,
        releaseDate: workReleaseDate,
        priceFcfa: Math.max(MIN_WORK_PRICE_FCFA, Math.round(workPrice)),
        transactionNumber:
          workTxNumber.trim() ||
          activeArtist.productionTransactionNumber ||
          activeArtist.artistTransactionNumber,
        lyrics:
          workType === 'single' || workType === 'clip'
            ? workLyrics.trim()
            : (tracks?.[0]?.lyrics || ''),
        coverUrl,
        mediaSourceUrl,
        sizeBytes: Math.max(1024, totalSizeBytes),
        streamsCount: 0,
        salesCount: 0,
        viewsCount: 0,
        likesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (backupMediaSourceUrl) {
        payload.backupMediaSourceUrl = backupMediaSourceUrl;
      }
      if (workType === 'clip' && linkedSingleId) {
        payload.linkedSingleId = linkedSingleId;
      }
      if (tracks) {
        payload.tracks = tracks;
      }

      await setDoc(doc(db, 'works', workId), payload);

      setWorkTitle('');
      setWorkProjectName('');
      setWorkLyrics('');
      setWorkTxNumber('');
      setSingleMediaFile(null);
      setSingleCoverFile(null);
      setTrackSlots([]);
      setLinkedSingleId('');
      setStatusMsg('Œuvre importée depuis votre appareil et publiée vers la Boutique !');
      await loadCreatorDetails();
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, `works/${workId}`);
      }
    } finally {
      setBusy(false);
      setWorkUploadStatus(null);
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtist) return;
    setErrorMsg(null);

    if (storyMediaType === 'text' && !storyCaption.trim()) {
      setErrorMsg('Saisissez le message texte de votre Story 24h.');
      return;
    }
    if ((storyMediaType === 'image' || storyMediaType === 'video') && (!storyTitle.trim() || !storyMediaFile)) {
      setErrorMsg('Ajoutez un titre et sélectionnez le fichier depuis votre appareil.');
      return;
    }

    setBusy(true);
    const storyId = sanitizeId(`str_${Date.now()}`);
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    try {
      let mediaUrl = '';
      if (storyMediaFile && storyMediaType !== 'text') {
        const up = await uploadLocalMediaFile(storyMediaFile);
        mediaUrl = up.mediaUrl;
      }

      const storyPayload: Record<string, unknown> = {
        artistId: activeArtist.id,
        ownerId: firebaseUser.uid,
        artistName: activeArtist.stageName,
        mediaType: storyMediaType,
        title: storyTitle.trim() || storyCaption.trim().slice(0, 60),
        caption: storyCaption.trim(),
        accentColor: activeArtist.designThemeId
          ? getPageDesignTheme(activeArtist.designThemeId)?.accentColor || storyAccent
          : storyAccent,
        likesCount: 0,
        createdAt: serverTimestamp(),
        expiresAt: expires,
      };
      if (mediaUrl) storyPayload.mediaUrl = mediaUrl;
      if (storyMediaType === 'video') {
        storyPayload.durationSeconds = storyVideoDuration;
        if (storyTrimRange) {
          storyPayload.trimStartSec = storyTrimRange.start;
          storyPayload.trimEndSec = storyTrimRange.end;
        }
      }

      await setDoc(doc(db, 'artistPages', activeArtist.id, 'stories', storyId), storyPayload);
      setStoryTitle('');
      setStoryCaption('');
      setStoryMediaFile(null);
      setStoryVideoDuration(0);
      setStoryTrimRange(null);
      setStatusMsg('Story 24h publiée exclusivement pour vos fans abonnés.');
      await loadCreatorDetails();
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, `artistPages/${activeArtist.id}/stories/${storyId}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeArtist) return;
    setErrorMsg(null);

    if (!postTitle.trim()) {
      setErrorMsg('Le titre est obligatoire.');
      return;
    }
    if (postMediaType === 'text' && !postContent.trim()) {
      setErrorMsg('Saisissez le message texte de votre publication.');
      return;
    }
    if ((postMediaType === 'image' || postMediaType === 'video') && !postMediaFile) {
      setErrorMsg('Sélectionnez une image ou une vidéo (10s à 10min) depuis votre appareil.');
      return;
    }

    setBusy(true);
    const postId = sanitizeId(`pst_${Date.now()}`);
    try {
      let mediaUrl = '';
      if (postMediaFile && postMediaType !== 'text') {
        const up = await uploadLocalMediaFile(postMediaFile);
        mediaUrl = up.mediaUrl;
      }

      const postPayload: Record<string, unknown> = {
        artistId: activeArtist.id,
        ownerId: firebaseUser.uid,
        artistName: activeArtist.stageName,
        mediaType: postMediaType,
        title: postTitle.trim(),
        content: postContent.trim(),
        likesCount: 0,
        viewsCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (mediaUrl) postPayload.mediaUrl = mediaUrl;
      if (postMediaType === 'video') postPayload.durationSeconds = postVideoDuration;

      await setDoc(doc(db, 'artistPages', activeArtist.id, 'posts', postId), postPayload);
      setPostTitle('');
      setPostContent('');
      setPostMediaFile(null);
      setPostVideoDuration(0);
      setStatusMsg("Publication ajoutée au Fil d'actualité.");
      await loadCreatorDetails();
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, `artistPages/${activeArtist.id}/posts/${postId}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!activeArtist) return;
    try {
      await deleteDoc(doc(db, 'artistPages', activeArtist.id, 'posts', postId));
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `artistPages/${activeArtist.id}/posts/${postId}`);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    if (!activeArtist) return;
    try {
      await deleteDoc(doc(db, 'artistPages', activeArtist.id, 'stories', storyId));
      setMyStories((prev) => prev.filter((s) => s.id !== storyId));
      setStatusMsg('Story retirée.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `artistPages/${activeArtist.id}/stories/${storyId}`);
    }
  };

  const handleDeleteWork = async (workId: string) => {
    try {
      await deleteDoc(doc(db, 'works', workId));
      setMyWorks((prev) => prev.filter((w) => w.id !== workId));
      if (editingWorkId === workId) setEditingWorkId(null);
      setStatusMsg('Produit retiré de la boutique.');
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `works/${workId}`);
    }
  };

  const handleReplyComment = async (postId: string, commentId: string) => {
    if (!activeArtist) return;
    const replyText = (replyDrafts[commentId] || '').trim();
    if (!replyText) return;
    try {
      await updateDoc(doc(db, 'artistPages', activeArtist.id, 'posts', postId, 'comments', commentId), {
        artistReply: replyText.slice(0, 600),
        repliedAt: new Date().toISOString(),
      });
      setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
      await loadCreatorDetails();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${activeArtist.id}/posts/${postId}/comments/${commentId}`);
    }
  };

  const handleCreateOrganizerPage = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (pageLimitReached) {
      setErrorMsg(
        'Limite atteinte : 1 seule Page (Artiste ou Organisateur / Société) est autorisée par compte et par appareil.'
      );
      return;
    }
    if (!orgName.trim()) {
      setErrorMsg('Veuillez renseigner le nom de votre organisation, société ou entreprise.');
      return;
    }
    setBusy(true);
    const organizerId = sanitizeId(`org_${firebaseUser.uid.slice(0, 12)}_${Date.now()}`);
    const autoExpiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await setDoc(doc(db, 'organizerPages', organizerId), {
        id: organizerId,
        ownerId: firebaseUser.uid,
        organizationName: orgName.trim(),
        pageCategory: orgCategory,
        country: orgCountry,
        description: orgDesc.trim(),
        photoUrl: userProfile.photoUrl || '',
        bannerUrl: '',
        accentColor: '#FF6600',
        secondaryColor: '#A67B5B',
        designThemeId: '',
        designThemeMode: 'night',
        isCertified: hasFullPreLaunchAccess,
        certificationStatus: hasFullPreLaunchAccess ? 'approved' : 'none',
        eligibilityStatus: hasFullPreLaunchAccess ? 'approved' : 'pending',
        subscriptionPlan: hasFullPreLaunchAccess ? '12m' : 'none',
        subscriptionExpiresAt: hasFullPreLaunchAccess ? autoExpiresAt : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        accountType: 'organizer',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      const createdLock: DevicePageLock = {
        pageId: organizerId,
        pageType: 'organizer',
        ownerId: firebaseUser.uid,
        pageName: orgName.trim(),
      };
      writeDevicePageLock(createdLock);
      setDevicePageLock(createdLock);
      setStatusMsg(
        hasFullPreLaunchAccess
          ? 'Page Organisateur / Société créée et activée automatiquement pour vos tests pré-lancement !'
          : `Page Organisateur / Société créée ! Activez votre abonnement et attendez la validation de ${ADMIN_DISPLAY_NAME}.`
      );
      await refreshUserData();
    } catch (err) {
      const details = err instanceof Error ? err.message : 'Erreur réseau ou permissions Firestore.';
      setErrorMsg(`Impossible de créer la Page Organisateur / Société : ${details}`);
      handleFirestoreError(err, OperationType.CREATE, `organizerPages/${organizerId}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePayOrganizerSubscription = async () => {
    if (!activeOrganizer || subLockRef.current) return;
    const sig = `${activeOrganizer.id}::${orgPlan}::${orgOperator}`;
    if (!orgSubKeyRef.current || orgSubKeyRef.current.sig !== sig) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      orgSubKeyRef.current = {
        sig,
        key: `osub_${firebaseUser.uid.slice(0, 8)}_${rand}`,
      };
    }
    const idempotencyKey = orgSubKeyRef.current.key;
    const startedAt = performance.now();

    subLockRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setOrgSubFeedback({
      phase: 'processing',
      message: `Validation et signature de votre abonnement ${orgPlan}...`,
    });
    try {
      const res = await fetch('/api/subscriptions/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: firebaseUser.uid,
          planId: orgPlan,
          isCertified: Boolean(activeOrganizer.isCertified),
          operator: orgOperator,
          displayCurrency: creatorCurrency,
          pageType: 'organizer',
          idempotencyKey,
        }),
      });
      const quote = await res.json();
      if (!res.ok) throw new Error(quote.error || 'Échec du paiement d’abonnement.');
      const txId = sanitizeId(`osub_${quote.referenceCode}`);

      await Promise.all([
        setDoc(doc(db, 'transactions', txId), {
          buyerUid: firebaseUser.uid,
          txType: 'organizer_subscription',
          operator: orgOperator,
          grossAmountFcfa: quote.finalPriceFcfa,
          operatorFeeFcfa: 0,
          operatorFeePercent: 0,
          groupedDiscountApplied: false,
          appRevenueFcfa: quote.finalPriceFcfa,
          referenceCode: quote.referenceCode,
          integritySeal: quote.integritySeal || '',
          itemsCount: 1,
          displayCurrency: creatorCurrency,
          gatewayProvider: String(quote.gatewayProvider || OPERATOR_LABELS[orgOperator]).slice(0, 80),
          status: 'completed',
          createdAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'organizerPages', activeOrganizer.id), {
          subscriptionPlan: orgPlan,
          subscriptionExpiresAt: quote.expiresAt,
          updatedAt: serverTimestamp(),
        }),
      ]);

      orgSubKeyRef.current = null;
      const elapsedMs = Math.round(performance.now() - startedAt);
      const okMsg = `Abonnement Organisateur activé via ${OPERATOR_LABELS[orgOperator]} (${formatZoneAmount(quote.finalPriceFcfa, creatorCurrency)}${creatorCurrency !== 'XOF' ? ` · ${formatFcfa(quote.finalPriceFcfa)}` : ''}).`;
      setStatusMsg(okMsg);
      setOrgSubFeedback({
        phase: 'success',
        message: okMsg,
        referenceCode: quote.referenceCode,
        integritySeal: quote.integritySeal || '',
        deduplicated: Boolean(quote.deduplicated),
        elapsedMs,
        externalCheckoutUrl:
          typeof quote.externalCheckoutUrl === 'string' ? quote.externalCheckoutUrl : undefined,
        gatewayMode: quote.gatewayMode,
      });
      await refreshUserData();
    } catch (err) {
      setOrgSubFeedback({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Échec du paiement d’abonnement.',
      });
      handleFirestoreError(err, OperationType.WRITE, `organizerPages/${activeOrganizer.id}`);
    } finally {
      subLockRef.current = false;
      setBusy(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrganizer) return;
    setErrorMsg(null);
    if (activeOrganizer.subscriptionPlan === 'none' && !hasFullPreLaunchAccess) {
      setErrorMsg('Abonnement requis pour diffuser une annonce événementielle.');
      return;
    }
    if ((annMediaType === 'image' || annMediaType === 'video') && !annMediaFile) {
      setErrorMsg('Sélectionnez une image ou une vidéo (10s à 10min) depuis votre appareil.');
      return;
    }

    setBusy(true);
    const annId = sanitizeId(`ann_${Date.now()}`);
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    try {
      let mediaUrl = '';
      if (annMediaFile && annMediaType !== 'text') {
        const up = await uploadLocalMediaFile(annMediaFile);
        mediaUrl = up.mediaUrl;
      }

      const annPayload: Record<string, unknown> = {
        organizerId: activeOrganizer.id,
        ownerId: firebaseUser.uid,
        organizationName: activeOrganizer.organizationName,
        announcementType: annType,
        mediaType: annMediaType,
        title: annTitle.trim(),
        description: annDesc.trim(),
        eventDate: annDate,
        location: annLocation.trim(),
        country: annCountry,
        ticketPricingSummary: annPricing.trim(),
        likesCount: 0,
        viewsCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAt: expires,
      };
      if (mediaUrl) annPayload.mediaUrl = mediaUrl;
      if (annMediaType === 'video') annPayload.durationSeconds = annVideoDuration;

      await setDoc(doc(db, 'organizerPages', activeOrganizer.id, 'announcements', annId), annPayload);
      setAnnTitle('');
      setAnnDesc('');
      setAnnLocation('');
      setAnnPricing('');
      setAnnMediaFile(null);
      setAnnVideoDuration(0);
      setStatusMsg("Annonce diffusée sur le fil d'actualité mondial (suppression automatique après 7 jours).");
      await loadCreatorDetails();
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, `organizerPages/${activeOrganizer.id}/announcements/${annId}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const mySingles = myWorks.filter((w) => w.workType === 'single');
  const authorPage = section === 'artist' ? activeArtist : activeOrganizer;
  const isPageAuthor = Boolean(firebaseUser && authorPage && authorPage.ownerId === firebaseUser.uid);
  const isEditingAuthorTheme =
    (section === 'artist' && showEditArtist) || (section === 'organizer' && showEditOrganizer);
  const resolvedThemeId =
    isPageAuthor && isEditingAuthorTheme
      ? section === 'artist'
        ? editArtistDesignTheme
        : editOrgDesignTheme
      : authorPage?.designThemeId;
  const authorTheme = getPageDesignTheme(resolvedThemeId);
  const authorThemeMode: 'day' | 'night' =
    isPageAuthor && isEditingAuthorTheme
      ? section === 'artist'
        ? editArtistDesignThemeMode
        : editOrgDesignThemeMode
      : authorPage?.designThemeMode === 'day'
        ? 'day'
        : 'night';
  const rawAccent =
    isPageAuthor && isEditingAuthorTheme
      ? section === 'artist'
        ? editArtistAccentColor
        : editOrgAccentColor
      : authorPage?.accentColor;
  const rawSecondary =
    isPageAuthor && isEditingAuthorTheme
      ? section === 'artist'
        ? editArtistSecondaryColor
        : editOrgSecondaryColor
      : authorPage?.secondaryColor;
  const authorAccent =
    authorTheme && /^#[0-9A-Fa-f]{6}$/.test(rawAccent || '')
      ? (rawAccent as string)
      : authorTheme?.accentColor;
  const authorSecondary =
    authorTheme && /^#[0-9A-Fa-f]{6}$/.test(rawSecondary || '')
      ? (rawSecondary as string)
      : authorTheme?.secondaryColor;

  const handleQuickThemeModeChange = async (nextMode: 'day' | 'night') => {
    if (section === 'artist') {
      setEditArtistDesignThemeMode(nextMode);
      if (activeArtist && isPageAuthor) {
        try {
          await updateDoc(doc(db, 'artistPages', activeArtist.id), {
            designThemeMode: nextMode,
            updatedAt: serverTimestamp(),
          });
          await refreshUserData();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `artistPages/${activeArtist.id}`);
        }
      }
    } else {
      setEditOrgDesignThemeMode(nextMode);
      if (activeOrganizer && isPageAuthor) {
        try {
          await updateDoc(doc(db, 'organizerPages', activeOrganizer.id), {
            designThemeMode: nextMode,
            updatedAt: serverTimestamp(),
          });
          await refreshUserData();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `organizerPages/${activeOrganizer.id}`);
        }
      }
    }
  };

  useEffect(() => {
    if (!isPageAuthor || !isEditingAuthorTheme) {
      window.dispatchEvent(new CustomEvent('pyramide:author-theme-preview', { detail: null }));
      return;
    }
    const payload =
      section === 'artist'
        ? {
            designThemeId: editArtistDesignTheme,
            designThemeMode: editArtistDesignThemeMode,
            accentColor: editArtistAccentColor,
            secondaryColor: editArtistSecondaryColor,
          }
        : {
            designThemeId: editOrgDesignTheme,
            designThemeMode: editOrgDesignThemeMode,
            accentColor: editOrgAccentColor,
            secondaryColor: editOrgSecondaryColor,
          };
    window.dispatchEvent(new CustomEvent('pyramide:author-theme-preview', { detail: payload }));
  }, [
    isPageAuthor,
    isEditingAuthorTheme,
    section,
    editArtistDesignTheme,
    editArtistDesignThemeMode,
    editArtistAccentColor,
    editArtistSecondaryColor,
    editOrgDesignTheme,
    editOrgDesignThemeMode,
    editOrgAccentColor,
    editOrgSecondaryColor,
  ]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(new CustomEvent('pyramide:author-theme-preview', { detail: null }));
    };
  }, []);

  return (
    <div className="relative space-y-8">
      <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div>
          <h2 className="inline-flex items-center gap-2.5 text-2xl font-bold text-stone-900 dark:text-stone-100">
            <PyramideLogo size={30} />
            <span>Création &amp; Gestion de la Page</span>
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Bibliothèque fichiers locaux · Contrat droits d’auteur · Diffusion 7 jours
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {authorTheme && isPageAuthor && (
            <div
              className="flex items-center gap-1 p-1 rounded-xl border border-stone-300/60 dark:border-stone-700/60 bg-white/80 dark:bg-stone-900/80"
              role="group"
              aria-label="Mode du thème de la page"
            >
              <button
                type="button"
                onClick={() => handleQuickThemeModeChange('day')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  authorThemeMode === 'day'
                    ? 'text-white shadow-sm'
                    : 'text-stone-600 dark:text-stone-300 hover:opacity-80'
                }`}
                style={authorThemeMode === 'day' ? { backgroundColor: authorAccent } : undefined}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Jour</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickThemeModeChange('night')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  authorThemeMode === 'night'
                    ? 'text-white shadow-sm'
                    : 'text-stone-600 dark:text-stone-300 hover:opacity-80'
                }`}
                style={authorThemeMode === 'night' ? { backgroundColor: authorAccent } : undefined}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Nuit</span>
              </button>
            </div>
          )}

          <div className="flex gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
            <button
              type="button"
              onClick={() => {
                setSection('artist');
                setErrorMsg(null);
                if (!activeArtist) setViewMode('manage');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                section === 'artist'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Page Artiste
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('organizer');
                setErrorMsg(null);
                if (!activeOrganizer) setViewMode('manage');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                section === 'organizer'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Organisateur / Société
            </button>
          </div>

          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'dashboard' ? 'manage' : 'dashboard'))}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
              viewMode === 'dashboard'
                ? 'bg-[#FF6600] border-[#FF6600] text-white'
                : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100 hover:border-[#FF6600]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>{viewMode === 'dashboard' ? 'Bibliothèque & Gestion' : 'Tableau de bord Page'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {viewMode === 'dashboard' ? (
        <PageDashboardPanel
          activeSection={section}
          activeArtist={activeArtist}
          activeOrganizer={activeOrganizer}
          myWorks={myWorks}
          myPostsCount={myPosts.length}
          myStoriesCount={myStories.length}
          myAnnouncementsCount={myAnnouncements.length}
          onGoToManage={() => setViewMode('manage')}
        />
      ) : section === 'artist' ? (
        !activeArtist ? (
          pageLimitReached ? (
            <div className="rounded-2xl border border-amber-400/50 bg-amber-50/70 dark:bg-stone-900 p-6 sm:p-8 space-y-4 max-w-2xl">
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                Limite de 1 Page par compte &amp; par appareil atteinte (1/1)
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                Un seul compte utilisateur et une seule Page sont autorisés sur cet appareil.{' '}
                {activeOrganizer
                  ? `Votre Page Organisateur / Société « ${activeOrganizer.organizationName} » est déjà active sur ce compte.`
                  : devicePageLock
                    ? `La Page « ${devicePageLock.pageName} » est déjà liée à cet appareil.`
                    : ''}
              </p>
              {activeOrganizer && (
                <button
                  type="button"
                  onClick={() => setSection('organizer')}
                  className="px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                >
                  Ouvrir ma Page Organisateur / Société
                </button>
              )}
            </div>
          ) : (
          <form
            noValidate
            onSubmit={handleCreateArtistPage}
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 space-y-6"
          >
            <div>
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                Formulaire légal obligatoire — Protection des droits d’auteur
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                Renseignez le Bloc Artiste et le Bloc Production pour automatiser la répartition en 3 parts sur chaque vente.
              </p>
            </div>

            <div className="space-y-4 pt-2 border-t border-stone-100 dark:border-stone-800">
              <h4 className="text-sm font-bold text-[#FF6600]">1. Bloc Artiste</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Nom de famille *</label>
                  <input type="text" required placeholder="Ex : Kouassi" value={artistLastName} onChange={(e) => setArtistLastName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Prénom(s) *</label>
                  <input type="text" required placeholder="Ex : Jean" value={artistFirstName} onChange={(e) => setArtistFirstName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Nom de scène *</label>
                  <input type="text" required placeholder="Ex : K-Flow" value={artistStageName} onChange={(e) => setArtistStageName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Date de naissance (privée) *</label>
                  <input type="date" required value={artistBirthDate} onChange={(e) => setArtistBirthDate(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Genre musical *</label>
                  <select value={artistGenre} onChange={(e) => setArtistGenre(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm">
                    {MUSICAL_GENRES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Pays *</label>
                  <select value={artistCountry} onChange={(e) => setArtistCountry(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm">
                    {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Téléphone Artiste *</label>
                  <input type="tel" required placeholder="+225 07..." value={artistPhone} onChange={(e) => setArtistPhone(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">E-mail Artiste *</label>
                  <input type="email" required placeholder="artiste@gmail.com" value={artistEmail} onChange={(e) => setArtistEmail(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Canal de versement Artiste</label>
                  <select value={artistPayoutChannel} onChange={(e) => setArtistPayoutChannel(e.target.value as PayoutChannelId)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs">
                    {PAYOUT_CHANNELS.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">N° de réception Afrique de l’Ouest Artiste *</label>
                  <input
                    type="text"
                    required
                    placeholder={
                      PAYOUT_CHANNELS.find((c) => c.id === artistPayoutChannel)?.placeholder ||
                      'Ex : +225 07 XX XX XX XX'
                    }
                    value={artistTxNum}
                    onChange={(e) => setArtistTxNum(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              {/* Choix obligatoire de perception des ventes : Direct (Oui) vs Transfert programmé par montant (Non) */}
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-3">
                <div className="space-y-0.5">
                  <label className="block text-xs font-bold text-stone-900 dark:text-stone-100">
                    Souhaitez-vous le paiement direct de vos ventes (Oui / Non) ? *
                  </label>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Choisissez <strong>Non</strong> pour programmer un transfert automatique uniquement lorsqu’un montant seuil est atteint et éviter ainsi les taux d’opérateurs sur chaque vente.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setArtistPayoutChoice('direct')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      artistPayoutChoice === 'direct'
                        ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                        : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-bold">Oui — Paiement direct sur chaque vente</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Reversement instantané à chaque achat (taux opérateur appliqué par transaction).
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArtistPayoutChoice('scheduled')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      artistPayoutChoice === 'scheduled'
                        ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                        : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-bold">Non — Transfert programmé par montant</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Cumule vos ventes sans frais répétés et déclenche le transfert au seuil fixé.
                    </div>
                  </button>
                </div>

                {artistPayoutChoice === 'scheduled' && (
                  <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-2">
                    <label className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                      Montant à programmer pour le transfert (FCFA) *
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[5000, 10000, 25000, 50000, 100000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setScheduledPayoutAmountFcfa(preset)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold ${
                            scheduledPayoutAmountFcfa === preset
                              ? 'border-[#FF6600] bg-[#FF6600] text-white'
                              : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300'
                          }`}
                        >
                          {preset.toLocaleString('fr-FR')} F
                        </button>
                      ))}
                    </div>
                    <div className="max-w-xs">
                      <input
                        type="number"
                        min={MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA}
                        step={500}
                        required
                        value={scheduledPayoutAmountFcfa}
                        onChange={(e) => setScheduledPayoutAmountFcfa(Number(e.target.value))}
                        placeholder="Montant personnalisé en FCFA"
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <p className="text-[11px] text-stone-500">
                      Minimum {MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA.toLocaleString('fr-FR')} FCFA · Le solde est transféré vers votre compte {PAYOUT_CHANNELS.find((c) => c.id === artistPayoutChannel)?.label} dès que ce montant est atteint.
                    </p>
                  </div>
                )}
              </div>

              {(() => {
                const liveSplit = computeArtistRegimeSplits({
                  regime: artistRegime,
                  hasManager,
                  hasPublisher,
                  hasFeaturing,
                });
                return (
                  <div className="rounded-xl border border-[#FF6600]/30 bg-orange-50/60 dark:bg-stone-950 p-4 text-xs text-stone-700 dark:text-stone-300 space-y-3">
                    <div className="space-y-1">
                      <p className="font-bold text-[#FF6600]">
                        Régime de répartition des fonds (0% commission Pyramide)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setArtistRegime('label')}
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            artistRegime === 'label'
                              ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600] font-semibold'
                              : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'
                          }`}
                        >
                          <div>Artiste de Label</div>
                          <div className="text-[10px] opacity-80 font-normal">
                            Art. {LABEL_SPLIT_RULES.artistPct}% · Prod {LABEL_SPLIT_RULES.productionPct}% · Beat {LABEL_SPLIT_RULES.beatmakerPct}% · Mgr {LABEL_SPLIT_RULES.managerPct}% · Éd. {LABEL_SPLIT_RULES.publisherPct}% · Feat {LABEL_SPLIT_RULES.featuredPct}%
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setArtistRegime('independent')}
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            artistRegime === 'independent'
                              ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600] font-semibold'
                              : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'
                          }`}
                        >
                          <div>Artiste Indépendant</div>
                          <div className="text-[10px] opacity-80 font-normal">
                            Art. {INDEPENDENT_SPLIT_RULES.artistPct}% · Mgr {INDEPENDENT_SPLIT_RULES.managerPct}% · Beat {INDEPENDENT_SPLIT_RULES.beatmakerPct}% · Éd. {INDEPENDENT_SPLIT_RULES.publisherPct}% · Feat {INDEPENDENT_SPLIT_RULES.featuredPct}%
                          </div>
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={hasManager} onChange={(e) => setHasManager(e.target.checked)} className="accent-[#FF6600]" />
                        <span>Manager ({artistRegime === 'label' ? '5%' : '10% si oui'})</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={hasPublisher} onChange={(e) => setHasPublisher(e.target.checked)} className="accent-[#FF6600]" />
                        <span>Éditeur / compositeur ({artistRegime === 'label' ? '5% si oui' : '10% si oui'})</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={hasFeaturing} onChange={(e) => setHasFeaturing(e.target.checked)} className="accent-[#FF6600]" />
                        <span>Featuring ({artistRegime === 'label' ? '15% si oui' : '20% si oui'})</span>
                      </label>
                    </div>
                    <p className="text-[11px]">
                      Répartition calculée :{' '}
                      <strong className="font-mono">
                        Artiste {liveSplit.artistPct}%
                        {artistRegime === 'label' ? ` · Prod ${liveSplit.productionPct}% (${liveSplit.productionNetPct}% net)` : ''}
                        {' · '}Beatmaker {liveSplit.beatmakerPct}%
                        {hasManager ? ` · Manager ${liveSplit.managerPct}%` : ''}
                        {hasPublisher ? ` · Éditeur ${liveSplit.publisherPct}%` : ''}
                        {hasFeaturing ? ` · Featuring ${liveSplit.featuredPct}%` : ''}
                      </strong>
                      . <strong>NB :</strong> frais d’agrégation <strong>-1,5%</strong> chez la production.
                    </p>
                  </div>
                );
              })()}
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Pourcentage de revenus Artiste (calculé auto) *
                </label>
                <input
                  type="number"
                  readOnly
                  value={computeArtistRegimeSplits({ regime: artistRegime, hasManager, hasPublisher, hasFeaturing }).artistPct || artistSharePct}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-900 px-3 py-2 text-sm font-mono tabular-nums text-stone-700 dark:text-stone-200 cursor-not-allowed"
                />
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-stone-100 dark:border-stone-800">
              <h4 className="text-sm font-bold text-[#A67B5B]">2. Bloc Production</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Nom du Producteur *</label>
                  <input type="text" required placeholder="Nom Producteur" value={prodLastName} onChange={(e) => setProdLastName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Prénom du Producteur *</label>
                  <input type="text" required placeholder="Prénom Producteur" value={prodFirstName} onChange={(e) => setProdFirstName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Nom de la maison de production *</label>
                  <input type="text" required placeholder="Ex : Abidjan Records" value={prodCompanyName} onChange={(e) => setProdCompanyName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Date de naissance Producteur *</label>
                  <input type="date" required value={prodBirthDate} onChange={(e) => setProdBirthDate(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Téléphone Production *</label>
                  <input type="tel" required placeholder="+225 05..." value={prodPhone} onChange={(e) => setProdPhone(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">E-mail Production *</label>
                  <input type="email" required placeholder="label@gmail.com" value={prodEmail} onChange={(e) => setProdEmail(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">Canal de versement Production</label>
                  <select value={prodPayoutChannel} onChange={(e) => setProdPayoutChannel(e.target.value as PayoutChannelId)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs">
                    {PAYOUT_CHANNELS.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">N° de réception Production *</label>
                  <input
                    type="text"
                    required
                    placeholder={
                      PAYOUT_CHANNELS.find((c) => c.id === prodPayoutChannel)?.placeholder ||
                      'Ex : +225 05 XX XX XX XX'
                    }
                    value={prodTxNum}
                    onChange={(e) => setProdTxNum(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center text-xs text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-950 rounded-xl px-4 py-2 border border-stone-200 dark:border-stone-800">
                  {artistRegime === 'label' ? (
                    <>
                      Part Production (Label) :{' '}
                      <strong className="ml-1.5 font-mono text-[#A67B5B]">
                        {computeArtistRegimeSplits({ regime: 'label', hasManager, hasPublisher, hasFeaturing }).productionPct}% (
                        {computeArtistRegimeSplits({ regime: 'label', hasManager, hasPublisher, hasFeaturing }).productionNetPct}% net après -{OPERATOR_FEE_PERCENT}% frais d’agrégation)
                      </strong>
                    </>
                  ) : (
                    <>
                      Régime Artiste Indépendant :{' '}
                      <strong className="ml-1.5 font-mono text-[#A67B5B]">
                        Frais d’agrégation -{OPERATOR_FEE_PERCENT}% chez la production / auto-production
                      </strong>
                    </>
                  )}
                </div>
              </div>
            </div>

            {isSuperAdmin ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
                Accès administrateur : vous pouvez ouvrir cette page sans remplir le contrat d’adhésion.
              </div>
            ) : (
              <div className="space-y-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <RightsDeclarationContractPanel
                  artist={
                    {
                      id: '',
                      ownerId: firebaseUser.uid,
                      stageName: artistStageName.trim() || 'Artiste',
                      genre: artistGenre,
                      country: artistCountry,
                      productionName: prodCompanyName.trim() || 'Production',
                      artistTransactionNumber: artistTxNum.trim(),
                      productionTransactionNumber: prodTxNum.trim(),
                      artistSharePercent: artistSharePct,
                      productionSharePercent: Math.max(0, 100 - artistSharePct),
                      artistRegime,
                      hasManager,
                      hasPublisher,
                      hasFeaturing,
                      isCertified: false,
                      certificationStatus: 'none',
                      eligibilityStatus: 'pending',
                      subscriptionPlan: 'none',
                      streamsCount: 0,
                      salesCount: 0,
                      viewsCount: 0,
                      likesCount: 0,
                      followersCount: 0,
                    } as ArtistPage
                  }
                  ownerUid={firebaseUser.uid}
                  embedded
                  requiredMode
                  controlledDraft={rightsDraft}
                  onControlledDraftChange={setRightsDraft}
                />
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="px-6 py-3 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] disabled:opacity-50"
            >
              {busy
                ? 'Création en cours...'
                : isSuperAdmin
                  ? 'Ouvrir ma Page Artiste'
                  : 'Valider le contrat et ouvrir ma Page Artiste'}
            </button>
          </form>
          )
        ) : !isSuperAdmin && !activeArtist.rightsDeclarationCompleted ? (
          <div className="space-y-6">
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Accès à votre Page Artiste « {activeArtist.stageName} » — Contrat d’adhésion requis
                </h3>
                <p className="text-xs text-stone-700 dark:text-stone-300">
                  Avant d’accéder à votre page, à vos publications et aux outils du studio, renseignez et validez le{' '}
                  <strong>Contrat d’adhésion et de droits d’auteur</strong> ci-dessous.
                </p>
              </div>
              <span className="inline-flex items-center rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                Formalité obligatoire d’éligibilité
              </span>
            </div>
            <RightsDeclarationContractPanel
              artist={activeArtist}
              ownerUid={firebaseUser.uid}
              isAdmin={isSuperAdmin}
              forceOpen
              requiredMode
              submitLabel="Valider le contrat et accéder à ma page"
              onArtistRegimeSaved={refreshUserData}
            />
          </div>
        ) : (
          <div className="space-y-8">
            {/* Artist Status + Custom Banner + Profile Edit + Subscription + Certification + Delete Page */}
            {(() => {
              const activeTheme = getPageDesignTheme(activeArtist.designThemeId);
              const artistAccent = /^#[0-9A-Fa-f]{6}$/.test(activeArtist.accentColor || '')
                ? (activeArtist.accentColor as string)
                : activeTheme?.accentColor || '#FF6600';
              const artistSecondary = /^#[0-9A-Fa-f]{6}$/.test(activeArtist.secondaryColor || '')
                ? (activeArtist.secondaryColor as string)
                : activeTheme?.secondaryColor || '#A67B5B';
              return (
                <div
                  className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden space-y-5 relative"
                  style={{
                    borderColor: activeTheme ? `${artistAccent}66` : undefined,
                    backgroundImage: activeTheme
                      ? `linear-gradient(180deg, ${artistSecondary}22 0%, transparent 220px)`
                      : undefined,
                  }}
                >
                  <div
                    className="relative h-40 sm:h-48 w-full overflow-hidden bg-stone-950"
                    style={{
                      background:
                        activeTheme?.gradientCss ||
                        `linear-gradient(135deg, ${artistAccent} 0%, ${artistSecondary} 100%)`,
                    }}
                  >
                    {(activeArtist.bannerUrl || activeTheme?.coverImageUrl) && (
                      <img
                        src={activeArtist.bannerUrl || activeTheme?.coverImageUrl}
                        alt={`Couverture profil de ${activeArtist.stageName}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                    <PageThemeAnimatedOverlay theme={activeTheme} />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/15" />
                    <div className="absolute bottom-3 left-6 right-6 flex items-end justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center text-white font-bold text-xl ring-2 ring-white/80 shadow-lg"
                          style={{
                            background: `linear-gradient(135deg, ${artistAccent}, ${artistSecondary})`,
                          }}
                        >
                          {activeArtist.photoUrl ? (
                            <img
                              src={activeArtist.photoUrl}
                              alt={activeArtist.stageName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            activeArtist.stageName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 text-white">
                          <div className="flex items-center gap-2">
                            <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                              {activeArtist.stageName}
                            </h3>
                            {activeArtist.isCertified && (
                              <BadgeCheck
                                className="w-5 h-5 shrink-0"
                                style={{ color: artistAccent }}
                              />
                            )}
                          </div>
                          <p className="text-xs text-white/85 truncate">
                            {activeArtist.genre} · {activeArtist.country} · Production : {activeArtist.productionName}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowEditArtist(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold backdrop-blur-sm border border-white/20 shrink-0 transition-colors"
                      >
                        <Palette className="w-3.5 h-3.5" style={{ color: artistAccent }} />
                        <span className="hidden sm:inline">Thème & Couleurs</span>
                        <span className="sm:hidden">Thème</span>
                      </button>
                    </div>
                  </div>

                  <div className="px-6 pb-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <p className="text-xs text-stone-500">
                          Régime{' '}
                          <strong className="text-[#FF6600]">
                            {(activeArtist.artistRegime || 'label') === 'label' ? 'Artiste de Label' : 'Artiste Indépendant'}
                          </strong>{' '}
                          ·{' '}
                          <span className="font-mono">
                            {activeArtist.artistSharePercent ?? DEFAULT_ARTIST_SHARE_PERCENT}% Artiste /{' '}
                            {activeArtist.productionSharePercent ?? DEFAULT_PRODUCTION_SHARE_PERCENT}% Ayants droit & Prod (-1,5% frais d’agrégation chez la production)
                          </span>
                        </p>
                        <p className="text-xs text-stone-600 dark:text-stone-300">
                          Éligibilité : <strong>{activeArtist.eligibilityStatus}</strong> · Abonnement :{' '}
                          <strong>{activeArtist.subscriptionPlan === 'none' ? 'Aucun actif' : activeArtist.subscriptionPlan}</strong>
                          {activeArtist.subscriptionExpiresAt && ` (jusqu’au ${formatShortDate(activeArtist.subscriptionExpiresAt)})`}
                        </p>
                        <p className="text-xs text-stone-600 dark:text-stone-300">
                          Versement ventes :{' '}
                          <strong className="text-[#FF6600]">
                            {activeArtist.payoutMode === 'scheduled'
                              ? `Transfert programmé dès ${formatZoneAmount(
                                  activeArtist.scheduledPayoutAmountFcfa || DEFAULT_SCHEDULED_PAYOUT_AMOUNT_FCFA,
                                  creatorCurrency
                                )}`
                              : 'Paiement direct sur chaque vente'}
                          </strong>
                        </p>
                        {activeArtist.bio && (
                          <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xl">
                            {activeArtist.bio}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-1 text-[11px] font-bold text-orange-700 dark:text-orange-300">
                            Audience : {(activeArtist.followersCount || 0).toLocaleString('fr-FR')} abonnés · {(activeArtist.viewsCount || 0).toLocaleString('fr-FR')} vues · {(activeArtist.likesCount || 0).toLocaleString('fr-FR')} j’aime
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            Streams : {(activeArtist.streamsCount || 0).toLocaleString('fr-FR')}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 dark:border-stone-700 px-2.5 py-1 text-[11px] font-semibold text-stone-700 dark:text-stone-200">
                            Authenticité :{' '}
                            {activeArtist.authenticityStatus === 'verified'
                              ? 'Vérifiée'
                              : activeArtist.authenticityStatus === 'pending'
                                ? 'En vérification'
                                : activeArtist.authenticityStatus === 'rejected'
                                  ? 'À corriger'
                                  : 'Non soumise'}
                          </span>
                          {activeArtist.rightsDeclarationCompleted ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              Contrat d’adhésion validé ✓
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              {isSuperAdmin ? 'Accès admin sans contrat' : 'Contrat d’adhésion requis'}
                            </span>
                          )}
                          {activeArtist.pyramidePartnerActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/30 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                              Boosté Pyramide · 10%
                            </span>
                          )}
                        </div>
                        <DiscCertificationShowcase artistId={activeArtist.id} compact />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {hasFullPreLaunchAccess &&
                          (activeArtist.eligibilityStatus !== 'approved' ||
                            activeArtist.subscriptionPlan === 'none' ||
                            !activeArtist.isCertified) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleActivateTestAccess('artist')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              <Check className="w-4 h-4" />
                              <span>Activer accès test complet</span>
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setShowAuthenticityPanel((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                            showAuthenticityPanel
                              ? 'border-emerald-500 text-emerald-600 bg-emerald-500/10'
                              : 'border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-emerald-500'
                          }`}
                        >
                          <BadgeCheck className="w-4 h-4 text-emerald-500" />
                          <span>Authenticité</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowEditArtist((v) => !v)}
                          style={
                            showEditArtist
                              ? {
                                  borderColor: artistAccent,
                                  color: artistAccent,
                                  backgroundColor: `${artistAccent}18`,
                                }
                              : undefined
                          }
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                            showEditArtist
                              ? ''
                              : 'border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:border-[#FF6600]'
                          }`}
                        >
                          <Pencil className="w-4 h-4" />
                          <span>Modifier ma Page</span>
                        </button>
                        {!activeArtist.isCertified && activeArtist.certificationStatus !== 'pending' && (
                          <button
                            type="button"
                            onClick={handleRequestCertification}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold"
                            style={{ borderColor: artistAccent, color: artistAccent }}
                          >
                            <Sparkles className="w-4 h-4" />
                            <span>Demander la Certification (-5% abo & prix libres)</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowProdChange((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold"
                        >
                          <RefreshCw className="w-4 h-4" style={{ color: artistSecondary }} />
                          <span>Changer de production</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteArtist((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Supprimer ma Page</span>
                        </button>
                      </div>
                    </div>

                    {showEditArtist && (
                      <form
                        onSubmit={handleSaveArtistEdit}
                        className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-5 bg-stone-50 dark:bg-stone-950 p-4 sm:p-5 rounded-xl"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold" style={{ color: editArtistAccentColor }}>
                            Personnalisation & Informations de ma Page Artiste
                          </h4>
                          <button
                            type="button"
                            onClick={() => setShowEditArtist(false)}
                            className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 inline-flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Fermer</span>
                          </button>
                        </div>

                        {/* Bannière & Palette de couleurs */}
                        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Palette className="w-4 h-4" style={{ color: editArtistAccentColor }} />
                              <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                                Bannière & Couleurs de votre Page Profil
                              </span>
                            </div>
                            <span className="text-[11px] text-stone-500">
                              Visible sur votre profil, vos classements & Galerie PY
                            </span>
                          </div>

                          <div
                            className="relative h-36 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-950"
                            style={{
                              background:
                                getPageDesignTheme(editArtistDesignTheme)?.gradientCss ||
                                `linear-gradient(135deg, ${editArtistAccentColor} 0%, ${editArtistSecondaryColor} 100%)`,
                            }}
                          >
                            {(editArtistBannerUrl || getPageDesignTheme(editArtistDesignTheme)?.coverImageUrl) && (
                              <img
                                src={editArtistBannerUrl || getPageDesignTheme(editArtistDesignTheme)?.coverImageUrl}
                                alt="Aperçu couverture profil & mode écran artiste"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                            <PageThemeAnimatedOverlay theme={getPageDesignTheme(editArtistDesignTheme)} compact />
                            <div
                              className="absolute inset-0 transition-all duration-300"
                              style={{
                                background:
                                  editArtistDesignThemeMode === 'day'
                                    ? `linear-gradient(to top, color-mix(in srgb, ${editArtistAccentColor} 45%, rgba(255,252,248,0.88)) 0%, rgba(255,252,248,0.18) 65%, transparent 100%)`
                                    : 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.28) 65%, transparent 100%)',
                              }}
                            />
                            <div
                              className={`absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between gap-2 ${
                                editArtistDesignThemeMode === 'day' ? 'text-stone-900' : 'text-white'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-extrabold truncate">
                                  {editStageName || activeArtist.stageName}
                                </p>
                                <p
                                  className={`text-[11px] truncate ${
                                    editArtistDesignThemeMode === 'day' ? 'text-stone-700' : 'text-white/80'
                                  }`}
                                >
                                  {editArtistGenre} · {editArtistCountry}
                                </p>
                              </div>
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold text-white shrink-0"
                                style={{ backgroundColor: editArtistAccentColor }}
                              >
                                {editArtistDesignThemeMode === 'day' ? (
                                  <Sun className="w-3 h-3" />
                                ) : (
                                  <Moon className="w-3 h-3" />
                                )}
                                {editArtistDesignThemeMode === 'day' ? 'Mode Jour' : 'Mode Nuit'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold cursor-pointer hover:border-[#FF6600]">
                              <ImageIcon className="w-3.5 h-3.5" style={{ color: editArtistAccentColor }} />
                              <span>Importer une couverture personnalisée (16:9)</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleArtistBannerUpload}
                                className="hidden"
                              />
                            </label>
                            {editArtistBannerUrl && (
                              <button
                                type="button"
                                onClick={() => setEditArtistBannerUrl('')}
                                className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 hover:text-red-500"
                              >
                                Revenir à la couverture du thème
                              </button>
                            )}
                          </div>

                          <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="block text-xs font-bold text-stone-900 dark:text-stone-100">
                                  14 Styles de Thème — 2 Modes (Jour &amp; Nuit)
                                </span>
                                <span className="text-[11px] font-medium text-[#FF6600]">
                                  Valable pour toutes les pages Artiste et Organisateur : choisissez un visuel, un mode Jour ou Nuit et vos couleurs pour habiller la page et toutes les rubriques.
                                </span>
                              </div>
                              <div
                                className="inline-flex items-center gap-1 p-1 rounded-xl border border-stone-300/70 dark:border-stone-700 bg-stone-100 dark:bg-stone-950"
                                role="group"
                                aria-label="Choisir le mode Jour ou Nuit du thème artiste"
                              >
                                <button
                                  type="button"
                                  onClick={() => setEditArtistDesignThemeMode('day')}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                    editArtistDesignThemeMode === 'day'
                                      ? 'text-white shadow-sm'
                                      : 'text-stone-600 dark:text-stone-300 hover:opacity-80'
                                  }`}
                                  style={
                                    editArtistDesignThemeMode === 'day'
                                      ? { backgroundColor: editArtistAccentColor }
                                      : undefined
                                  }
                                >
                                  <Sun className="w-3.5 h-3.5" />
                                  <span>Mode Jour</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditArtistDesignThemeMode('night')}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                    editArtistDesignThemeMode === 'night'
                                      ? 'text-white shadow-sm'
                                      : 'text-stone-600 dark:text-stone-300 hover:opacity-80'
                                  }`}
                                  style={
                                    editArtistDesignThemeMode === 'night'
                                      ? { backgroundColor: editArtistAccentColor }
                                      : undefined
                                  }
                                >
                                  <Moon className="w-3.5 h-3.5" />
                                  <span>Mode Nuit</span>
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-2.5">
                              {PAGE_DESIGN_THEMES.map((theme) => {
                                const isSel = editArtistDesignTheme === theme.id;
                                return (
                                  <button
                                    key={theme.id}
                                    type="button"
                                    onClick={() => {
                                      setEditArtistDesignTheme(theme.id);
                                      setEditArtistAccentColor(theme.accentColor);
                                      setEditArtistSecondaryColor(theme.secondaryColor);
                                      setEditArtistBannerUrl('');
                                    }}
                                    aria-label="Choisir ce thème visuel"
                                    className={`group relative rounded-xl overflow-hidden border-2 text-left transition-all ${
                                      isSel
                                        ? 'border-[#FF6600] ring-2 ring-[#FF6600]/40 scale-[1.02] shadow-lg'
                                        : 'border-stone-300/70 dark:border-stone-700 hover:border-[#FF6600]/70'
                                    }`}
                                  >
                                    <div className="relative aspect-[3/4.5] w-full overflow-hidden bg-stone-950">
                                      <img
                                        src={theme.coverImageUrl}
                                        alt=""
                                        loading="lazy"
                                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                      />
                                      {isSel && (
                                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#FF6600] text-white flex items-center justify-center shadow-md">
                                          <Check className="w-3.5 h-3.5" />
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                            {editArtistDesignTheme && (
                              <button
                                type="button"
                                onClick={() => setEditArtistDesignTheme('')}
                                className="text-[11px] text-stone-500 hover:text-red-500 underline"
                              >
                                Retirer le thème visuel
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                            <div className="space-y-2">
                              <span className="block text-[11px] font-medium text-stone-500">
                                Palettes pré-conçues
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {ARTIST_THEME_PRESETS.map((preset) => {
                                  const selected =
                                    editArtistAccentColor.toLowerCase() === preset.accent.toLowerCase() &&
                                    editArtistSecondaryColor.toLowerCase() === preset.secondary.toLowerCase();
                                  return (
                                    <button
                                      key={preset.name}
                                      type="button"
                                      onClick={() => {
                                        setEditArtistAccentColor(preset.accent);
                                        setEditArtistSecondaryColor(preset.secondary);
                                      }}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                                        selected
                                          ? 'border-stone-900 dark:border-white bg-stone-100 dark:bg-stone-800'
                                          : 'border-stone-200 dark:border-stone-800 hover:border-stone-400'
                                      }`}
                                    >
                                      <span
                                        className="w-3.5 h-3.5 rounded-sm shrink-0"
                                        style={{
                                          background: `linear-gradient(135deg, ${preset.accent}, ${preset.secondary})`,
                                        }}
                                      />
                                      <span>{preset.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-stone-500 mb-1">
                                  Couleur principale
                                </label>
                                <div className="flex items-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5">
                                  <input
                                    type="color"
                                    value={editArtistAccentColor}
                                    onChange={(e) => setEditArtistAccentColor(e.target.value)}
                                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                                  />
                                  <span className="text-xs font-mono uppercase">{editArtistAccentColor}</span>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-stone-500 mb-1">
                                  Couleur secondaire
                                </label>
                                <div className="flex items-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5">
                                  <input
                                    type="color"
                                    value={editArtistSecondaryColor}
                                    onChange={(e) => setEditArtistSecondaryColor(e.target.value)}
                                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                                  />
                                  <span className="text-xs font-mono uppercase">{editArtistSecondaryColor}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#FF6600] to-[#A67B5B] overflow-hidden shrink-0 flex items-center justify-center text-white font-bold text-lg">
                      {editArtistPhotoUrl ? (
                        <img
                          src={editArtistPhotoUrl}
                          alt={editStageName || 'Artiste'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        (editStageName || activeArtist.stageName).charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold cursor-pointer hover:border-[#FF6600]">
                        <Camera className="w-3.5 h-3.5 text-[#FF6600]" />
                        <span>Changer la photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleArtistPhotoUpload}
                          className="hidden"
                        />
                      </label>
                      {editArtistPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => setEditArtistPhotoUrl('')}
                          className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 hover:text-red-500"
                        >
                          Retirer la photo
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-stone-500 mb-1">
                        Nom de scène *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={editStageName}
                        onChange={(e) => setEditStageName(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-500 mb-1">
                        Genre musical *
                      </label>
                      <select
                        value={editArtistGenre}
                        onChange={(e) => setEditArtistGenre(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                      >
                        {MUSICAL_GENRES.map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-500 mb-1">
                        Pays *
                      </label>
                      <select
                        value={editArtistCountry}
                        onChange={(e) => setEditArtistCountry(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                      >
                        {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-500 mb-1">
                        N° de réception Pyramide Artiste *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={editArtistTxNum}
                        onChange={(e) => setEditArtistTxNum(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3.5 space-y-2.5">
                    <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-200">
                      Mode de perception des ventes (paiement direct ou transfert programmé)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setEditArtistPayoutMode('direct')}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          editArtistPayoutMode === 'direct'
                            ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                            : 'border-stone-300 dark:border-stone-700'
                        }`}
                      >
                        Oui — Paiement direct sur chaque vente
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditArtistPayoutMode('scheduled')}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          editArtistPayoutMode === 'scheduled'
                            ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                            : 'border-stone-300 dark:border-stone-700'
                        }`}
                      >
                        Non — Transfert programmé par montant
                      </button>
                    </div>
                    {editArtistPayoutMode === 'scheduled' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-stone-500">Seuil de transfert (FCFA) :</span>
                        <input
                          type="number"
                          min={MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA}
                          step={500}
                          value={editScheduledPayoutAmountFcfa}
                          onChange={(e) => setEditScheduledPayoutAmountFcfa(Number(e.target.value))}
                          className="w-40 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-stone-500 mb-1">
                      Biographie / Présentation officielle (visible par les fans)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={800}
                      placeholder="Décrivez votre univers musical, votre parcours et vos actualités..."
                      value={editArtistBio}
                      onChange={(e) => setEditArtistBio(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{busy ? 'Enregistrement...' : 'Enregistrer les modifications'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEditArtist(false)}
                      className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                    >
                      Annuler
                    </button>
                  </div>
                </form>
              )}

              {confirmDeleteArtist && (
                <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-red-800 dark:text-red-200">
                    La suppression de votre Page Artiste effacera définitivement votre contrat, vos œuvres, stories et publications.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteArtist(false)}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDeleteArtistPage}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                    >
                      Confirmer la suppression
                    </button>
                  </div>
                </div>
              )}

              {/* Subscription Pricing Grid */}
              <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    Abonnement Page Artiste{' '}
                    {activeArtist.pyramidePartnerActive
                      ? '(Gratuit — Partenaire Pyramide 10%)'
                      : activeArtist.isCertified
                        ? '(Remise Certifié -5% appliquée)'
                        : ''}
                  </h4>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950">
                    <Globe className="w-3.5 h-3.5 text-[#FF6600]" />
                    <span className="text-[11px] text-stone-500">Zone Artiste ({activeArtist.country}) :</span>
                    <select
                      aria-label="Devise abonnement artiste"
                      value={creatorCurrency}
                      onChange={(e) => setDisplayCurrency(e.target.value as DisplayCurrencyCode, true)}
                      className="bg-transparent text-xs font-bold text-stone-900 dark:text-stone-100 focus:outline-none"
                    >
                      {SUPPORTED_DISPLAY_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code} className="bg-white dark:bg-stone-900">
                          {c.code} ({c.symbol})
                        </option>
                      ))}
                    </select>
                    {isManualCurrency && (
                      <button
                        type="button"
                        onClick={resetZoneCurrency}
                        className="text-[10px] font-semibold text-[#FF6600] hover:underline ml-1"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>
                {activeArtist.pyramidePartnerActive ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Abonnement gratuit actif (0 FCFA) grâce à votre contrat partenaire Pyramide (10%). Aucun paiement d’abonnement requis tant que ce contrat est actif.
                  </div>
                ) : (
                <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {ARTIST_SUBSCRIPTION_PLANS.map((plan) => {
                    const quote = calculateSubscriptionAmount(plan.id, activeArtist.isCertified, 'artist');
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlan(plan.id)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          selectedPlan === plan.id
                            ? 'border-[#FF6600] bg-[#FF6600]/10'
                            : 'border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        <div className="text-xs font-semibold text-stone-500">{plan.label}</div>
                        <div className="text-base font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-0.5">
                          {formatZoneAmount(quote.finalPriceFcfa, creatorCurrency)}
                        </div>
                        {creatorCurrency !== 'XOF' && (
                          <div className="text-[10px] font-mono text-stone-500">
                            Base : {formatFcfa(quote.finalPriceFcfa)}
                          </div>
                        )}
                        {quote.discountFcfa > 0 && (
                          <div className="text-[11px] text-[#FF6600] line-through font-mono">
                            {formatZoneAmount(quote.basePriceFcfa, creatorCurrency)}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <PaymentOperatorBadge operator={subOperator} size="sm" />
                  <select
                    value={subOperator}
                    onChange={(e) => setSubOperator(e.target.value as PaymentOperator)}
                    className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs font-medium"
                  >
                    {PAYMENT_OPERATOR_GROUPS.map((grp) => (
                      <optgroup key={grp.id} label={grp.title}>
                        {grp.operators.map((op) => (
                          <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePayArtistSubscription}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {busy && artistSubFeedback.phase === 'processing'
                        ? 'Traitement sécurisé...'
                        : `Activer / Renouveler (${formatZoneAmount(calculateSubscriptionAmount(selectedPlan, activeArtist.isCertified, 'artist').finalPriceFcfa, creatorCurrency)})`}
                    </span>
                  </button>
                </div>
                <PaymentRequestStatus feedback={artistSubFeedback} />
                </>
                )}
              </div>

              {showProdChange && (
                <form
                  onSubmit={handleSubmitProductionChange}
                  className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-3 bg-stone-50 dark:bg-stone-950 p-4 rounded-xl"
                >
                  <h4 className="text-sm font-bold text-[#A67B5B]">
                    Procédure obligatoire de changement de maison de production
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" required placeholder="Nom nouveau producteur *" value={newProdLastName} onChange={(e) => setNewProdLastName(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                    <input type="text" required placeholder="Prénom *" value={newProdFirstName} onChange={(e) => setNewProdFirstName(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                    <input type="text" required placeholder="Nouvelle maison de production *" value={newProdCompany} onChange={(e) => setNewProdCompany(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                    <input type="date" required value={newProdBirthDate} onChange={(e) => setNewProdBirthDate(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                    <input type="tel" required placeholder="Téléphone *" value={newProdPhone} onChange={(e) => setNewProdPhone(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                    <input type="email" required placeholder="E-mail *" value={newProdEmail} onChange={(e) => setNewProdEmail(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                    <select value={newProdPayoutChannel} onChange={(e) => setNewProdPayoutChannel(e.target.value as PayoutChannelId)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs">
                      {PAYOUT_CHANNELS.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.label}
                        </option>
                      ))}
                    </select>
                    <input type="text" required placeholder="N° transaction / IBAN Production *" value={newProdTxNum} onChange={(e) => setNewProdTxNum(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-mono" />
                    <input type="text" readOnly value={`${activeArtist.artistSharePercent ?? newArtistSharePct}% Artiste / ${activeArtist.productionSharePercent ?? DEFAULT_PRODUCTION_SHARE_PERCENT}% Prod & ayants droit (-1,5% frais d’agrégation)`} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-900 px-3 py-2 text-xs font-mono text-stone-600 dark:text-stone-300" />
                    <input type="text" required placeholder="Motif de la résiliation / changement *" value={changeReason} onChange={(e) => setChangeReason(e.target.value)} className="sm:col-span-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs" />
                  </div>
                  <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-[#A67B5B] text-white text-xs font-semibold">
                    Enregistrer le changement légal
                  </button>
                </form>
              )}
                  </div>
                </div>
              );
            })()}

            {showAuthenticityPanel && (
              <form
                onSubmit={handleSaveAuthenticityProof}
                className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                      Preuve d’authenticité de la Page Artiste
                    </h3>
                    <p className="text-[11px] text-stone-600 dark:text-stone-300">
                      Ajoutez votre numéro CNI, un selfie vidéo de 30s et/ou une confirmation par courriel pour valider votre page auprès de PY bLOOd.
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    Statut :{' '}
                    {activeArtist.autoApprovedByAi
                      ? 'Approuvé par la Direction IA (protocole 1h)'
                      : activeArtist.authenticityStatus === 'verified'
                        ? 'Vérifiée'
                        : activeArtist.authenticityStatus === 'pending'
                          ? (() => {
                              const submittedMs = toDateMs(
                                activeArtist.authenticitySubmittedAt ||
                                  activeArtist.updatedAt ||
                                  activeArtist.createdAt
                              );
                              const minsLeft = Math.max(
                                1,
                                Math.ceil((AI_AUTO_APPROVAL_DELAY_MS - (Date.now() - submittedMs)) / 60000)
                              );
                              return `En cours (auto-approbation IA dans ~${minsLeft} min)`;
                            })()
                          : activeArtist.authenticityStatus === 'rejected'
                            ? 'À corriger'
                            : 'Non soumise'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                      Numéro CNI / Passeport
                    </label>
                    <input
                      type="text"
                      value={cniNumberInput}
                      onChange={(e) => setCniNumberInput(e.target.value)}
                      placeholder="Ex : CI-0098765432"
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                      Courriel officiel de confirmation
                    </label>
                    <input
                      type="email"
                      value={authenticityEmailInput}
                      onChange={(e) => setAuthenticityEmailInput(e.target.value)}
                      placeholder="artiste@domaine.com"
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-stone-300 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={emailConfirmedInput}
                        onChange={(e) => setEmailConfirmedInput(e.target.checked)}
                      />
                      <span>Je confirme que ce courriel m’appartient et est actif</span>
                    </label>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-emerald-500/60 bg-white dark:bg-stone-900 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer hover:bg-emerald-500/10">
                    <Camera className="w-4 h-4" />
                    <span>
                      {uploadingSelfie
                        ? 'Envoi selfie vidéo...'
                        : selfieVideoUrlInput
                          ? `Remplacer selfie 30s${selfieVideoDuration > 0 ? ` (${Math.round(selfieVideoDuration)}s)` : ''}`
                          : 'Importer selfie vidéo (30s recommandé)'}
                    </span>
                    <input
                      type="file"
                      accept="video/*"
                      capture="user"
                      className="hidden"
                      onChange={(e) => void handleSelfieVideoUpload(e)}
                    />
                  </label>
                  {selfieVideoUrlInput && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Selfie vidéo enregistré ✓
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={busy || uploadingSelfie}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    Soumettre ma preuve d’authenticité
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAuthenticityPanel(false)}
                    className="rounded-xl border border-stone-300 dark:border-stone-700 px-3.5 py-2 text-xs"
                  >
                    Fermer
                  </button>
                </div>
              </form>
            )}

            <PyramidePartnerContractCard
              artist={activeArtist}
              contract={artistContract}
              ownerUid={firebaseUser.uid}
              onUpdated={refreshUserData}
            />

            <RightsDeclarationContractPanel
              artist={activeArtist}
              ownerUid={firebaseUser.uid}
              isAdmin={isSuperAdmin}
              onArtistRegimeSaved={refreshUserData}
            />

            {/* Bibliothèque (Local Device File Upload) + Story 24h + Fil Actu */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              <form
                onSubmit={handlePublishWork}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Music2 className="w-5 h-5 text-[#FF6600]" />
                  <div>
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      Bibliothèque (Fichiers depuis votre appareil)
                    </h3>
                    <p className="text-[11px] text-stone-500">
                      Import direct depuis la galerie ou le stockage (téléphone, tablette, ordinateur).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input type="text" required placeholder="Titre du morceau / projet *" value={workTitle} onChange={(e) => setWorkTitle(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                  <select value={workType} onChange={(e) => handleWorkTypeChange(e.target.value as WorkType)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm">
                    <option value="single">Single (1 Titre · {formatZoneAmount(STANDARD_WORK_PRICES_FCFA.single, creatorCurrency, { compact: true })})</option>
                    <option value="mixtape">Mix Projet ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.mixtape, creatorCurrency, { compact: true })})</option>
                    <option value="album">Album ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.album, creatorCurrency, { compact: true })})</option>
                    <option value="clip">Clip officiel ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.clip, creatorCurrency, { compact: true })})</option>
                  </select>
                  {workType !== 'clip' && (
                    <>
                      <input
                        type="text"
                        placeholder="Nom du projet (ex : Rêves d'Abidjan Vol.1)"
                        value={workProjectName}
                        onChange={(e) => setWorkProjectName(e.target.value)}
                        className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                      />
                      <select
                        value={workProjectGenre}
                        onChange={(e) => setWorkProjectGenre(e.target.value as ProjectGenre)}
                        className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                      >
                        {PROJECT_GENRES.map((pg) => (
                          <option key={pg} value={pg}>
                            Genre du projet : {pg}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                  <input type="date" required value={workReleaseDate} onChange={(e) => setWorkReleaseDate(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                  {activeArtist.isCertified || workType === 'mixtape' || workType === 'album' ? (
                    <div className="space-y-1">
                      <input
                        type="number"
                        min={MIN_WORK_PRICE_FCFA}
                        required
                        placeholder="Prix du projet FCFA (modifiable)"
                        value={workPrice}
                        onChange={(e) => setWorkPrice(Number(e.target.value))}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono"
                      />
                      <p className="text-[10px] font-mono text-[#FF6600]">
                        Prix modifiable · Défaut : {formatZoneAmount(STANDARD_WORK_PRICES_FCFA[workType], creatorCurrency)}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono flex items-center justify-between">
                      <span className="text-xs text-stone-500">Tarif officiel :</span>
                      <strong className="text-[#FF6600] tabular-nums">{formatZoneAmount(STANDARD_WORK_PRICES_FCFA[workType], creatorCurrency)}</strong>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-3 py-2 text-[11px] text-stone-600 dark:text-stone-400 flex flex-wrap gap-x-3 gap-y-1">
                  <span>Tarifs officiels ({creatorCurrency}) :</span>
                  <span><strong className="text-stone-900 dark:text-stone-200">Single (1 titre)</strong> {formatZoneAmount(STANDARD_WORK_PRICES_FCFA.single, creatorCurrency, { compact: true })}</span>
                  <span>·</span>
                  <span><strong className="text-stone-900 dark:text-stone-200">Clip officiel</strong> {formatZoneAmount(STANDARD_WORK_PRICES_FCFA.clip, creatorCurrency, { compact: true })}</span>
                  <span>·</span>
                  <span><strong className="text-stone-900 dark:text-stone-200">Mix Projet</strong> {formatZoneAmount(STANDARD_WORK_PRICES_FCFA.mixtape, creatorCurrency, { compact: true })}</span>
                  <span>·</span>
                  <span><strong className="text-stone-900 dark:text-stone-200">Album</strong> {formatZoneAmount(STANDARD_WORK_PRICES_FCFA.album, creatorCurrency, { compact: true })}</span>
                </div>

                <input
                  type="text"
                  placeholder={`N° unique de transaction Production (par défaut : ${activeArtist.productionTransactionNumber || activeArtist.artistTransactionNumber})`}
                  value={workTxNumber}
                  onChange={(e) => setWorkTxNumber(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono"
                />

                {workType === 'clip' && mySingles.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-medium text-stone-500 mb-1">
                      Associer à un Single existant (affiché juste après le Single dans Galerie PY)
                    </label>
                    <select
                      value={linkedSingleId}
                      onChange={(e) => setLinkedSingleId(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                    >
                      <option value="">Clip indépendant</option>
                      {mySingles.map((s) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Single or Clip Uploaders */}
                {(workType === 'single' || workType === 'clip') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3.5 cursor-pointer hover:border-[#FF6600] space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                        {workType === 'single' ? <FileAudio className="w-4 h-4 text-[#FF6600]" /> : <Film className="w-4 h-4 text-[#FF6600]" />}
                        <span>{workType === 'single' ? 'Ajouter 1 fichier audio *' : 'Ajouter 1 fichier vidéo *'}</span>
                      </div>
                      <p className="text-[11px] text-stone-500 truncate">
                        {singleMediaFile
                          ? `${singleMediaFile.name} (${formatBytes(singleMediaFile.size)})`
                          : 'Durée supportée : jusqu’à 1h+ (optimisation audio auto)'}
                      </p>
                      <input
                        type="file"
                        accept={workType === 'single' ? 'audio/*' : 'video/*'}
                        onChange={(e) => setSingleMediaFile(e.target.files?.[0] ?? null)}
                        className="hidden"
                      />
                    </label>

                    <div className="space-y-2">
                      <label className="block rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3.5 cursor-pointer hover:border-[#FF6600] space-y-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                          <ImageIcon className="w-4 h-4 text-[#A67B5B]" />
                          <span>{workType === 'clip' ? 'Ajouter cover du clip (image) *' : 'Ajouter 1 cover (image) *'}</span>
                        </div>
                        <p className="text-[11px] text-stone-500 truncate">
                          {singleCoverFile
                            ? `${singleCoverFile.name} (${formatBytes(singleCoverFile.size)})`
                            : 'Image PNG / JPG / WebP'}
                        </p>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setSingleCoverFile(e.target.files?.[0] ?? null)}
                          className="hidden"
                        />
                      </label>
                      {singleCoverFile && (
                        <button
                          type="button"
                          onClick={() => setEditorTarget({ target: 'cover', file: singleCoverFile })}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-[#FF6600]/40 bg-[#FF6600]/10 hover:bg-[#FF6600]/20 text-[11px] font-semibold text-[#FF6600]"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Retoucher / Recadrer la cover</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Mixtape (6-8) or Album (10-20) — 1 Single Unique Cover + Global Multi-File Selection */}
                {(workType === 'mixtape' || workType === 'album') && (
                  <div className="space-y-3">
                    {/* 1. Single unique cover shared across ALL tracks */}
                    <div className="space-y-2">
                      <label className="flex items-center gap-3 rounded-xl border border-dashed border-[#A67B5B]/70 bg-[#A67B5B]/5 p-3 cursor-pointer hover:border-[#FF6600] transition-colors">
                        {singleCoverPreviewUrl ? (
                          <img
                            src={singleCoverPreviewUrl}
                            alt="Aperçu cover unique"
                            className="w-16 h-16 rounded-lg object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-6 h-6 text-[#A67B5B]" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                            {workType === 'mixtape'
                              ? '1 seule cover unique pour tout le Mix Projet *'
                              : '1 seule cover unique pour tout l’Album *'}
                          </p>
                          <p className="text-[11px] text-stone-500 truncate">
                            {singleCoverFile
                              ? `${singleCoverFile.name} (${formatBytes(singleCoverFile.size)}) · appliquée à toutes les pistes`
                              : 'Une unique image PNG / JPG / WebP partagée par tous les fichiers audio'}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px] font-semibold text-stone-700 dark:text-stone-200 shrink-0">
                          {singleCoverFile ? 'Changer' : 'Choisir'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setSingleCoverFile(e.target.files?.[0] ?? null)}
                          className="hidden"
                        />
                      </label>
                      {singleCoverFile && (
                        <button
                          type="button"
                          onClick={() => setEditorTarget({ target: 'cover', file: singleCoverFile })}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-[#FF6600]/40 bg-[#FF6600]/10 hover:bg-[#FF6600]/20 text-[11px] font-semibold text-[#FF6600]"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Retoucher / Recadrer la cover unique</span>
                        </button>
                      )}
                    </div>

                    {/* 2. Global multi-file audio selection */}
                    <label className="block rounded-xl border border-dashed border-[#FF6600]/60 bg-[#FF6600]/5 p-4 cursor-pointer text-center space-y-1 hover:border-[#FF6600] transition-colors">
                      <Upload className="w-5 h-5 text-[#FF6600] mx-auto" />
                      <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        Sélection globale des fichiers audio du projet
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {trackSlots.length > 0
                          ? `${trackSlots.length} piste(s) prête(s) — cliquez ici pour remplacer la sélection globale`
                          : 'Sélectionnez vos fichiers audio · 1 cover unique partagée'}
                      </p>
                      <input
                        type="file"
                        multiple
                        accept="audio/*"
                        onChange={(e) => handleBatchAudioSelect(e, false)}
                        className="hidden"
                      />
                    </label>

                    {trackSlots.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            {trackSlots.length} piste{trackSlots.length > 1 ? 's' : ''} ajoutée{trackSlots.length > 1 ? 's' : ''} (illimité)
                          </span>
                          <div className="flex items-center gap-2">
                            <label className="text-[11px] font-semibold text-[#FF6600] cursor-pointer hover:underline">
                              + Ajouter des fichiers
                              <input
                                type="file"
                                multiple
                                accept="audio/*"
                                onChange={(e) => handleBatchAudioSelect(e, true)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setTrackSlots([]);
                                setErrorMsg(null);
                              }}
                              className="text-[11px] font-semibold text-stone-500 hover:text-red-500"
                            >
                              Tout vider
                            </button>
                          </div>
                        </div>

                        <div className="max-h-[34rem] overflow-y-auto space-y-2 pr-1">
                          {trackSlots.map((slot, idx) => (
                            <div
                              key={slot.id}
                              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-2.5 space-y-2"
                            >
                              <div className="flex items-center gap-2">
                                <span className="w-5 text-[11px] font-mono text-stone-500 shrink-0 text-center">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                {singleCoverPreviewUrl && (
                                  <img
                                    src={singleCoverPreviewUrl}
                                    alt=""
                                    className="w-7 h-7 rounded object-cover shrink-0 border border-stone-200 dark:border-stone-700"
                                  />
                                )}
                                <input
                                  type="text"
                                  value={slot.title}
                                  onChange={(e) => handleTrackTitleChange(idx, e.target.value)}
                                  className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1 text-xs"
                                  placeholder={`Titre piste ${idx + 1}`}
                                />
                                <span className="hidden sm:inline text-[10px] font-mono text-stone-400 shrink-0">
                                  {formatBytes(slot.audioFile.size)}
                                </span>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleMoveTrackSlot(idx, -1)}
                                    disabled={idx === 0}
                                    aria-label="Monter la piste"
                                    className="p-1 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 disabled:opacity-30"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMoveTrackSlot(idx, 1)}
                                    disabled={idx === trackSlots.length - 1}
                                    aria-label="Descendre la piste"
                                    className="p-1 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 disabled:opacity-30"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTrackSlot(idx)}
                                    aria-label="Retirer la piste"
                                    className="p-1 rounded text-stone-400 hover:text-red-500"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <textarea
                                rows={2}
                                maxLength={6000}
                                value={slot.lyrics}
                                onChange={(e) => handleTrackLyricsChange(idx, e.target.value)}
                                placeholder={`Lyrics piste ${idx + 1} (${workType === 'mixtape' ? 'Mix Projet' : 'Album'})`}
                                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(workType === 'single' || workType === 'clip') && (
                  <textarea rows={3} placeholder="Paroles (Mode Lyrics synchronisé en ligne)" value={workLyrics} onChange={(e) => setWorkLyrics(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                )}
                {workUploadStatus && (
                  <p className="text-xs font-semibold text-[#FF6600] text-center">
                    {workUploadStatus}
                  </p>
                )}
                <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] disabled:opacity-60">
                  {busy ? (workUploadStatus || 'Téléversement en cours...') : 'Publier vers la Boutique'}
                </button>

                {myWorks.length > 0 && (
                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
                    <p className="text-xs font-semibold text-stone-500">Œuvres publiées ({myWorks.length})</p>
                    {myWorks.map((w) => (
                      <div key={w.id} className="rounded-xl border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 px-3 py-2 space-y-2">
                        <div className="text-xs flex items-center justify-between gap-2 text-stone-700 dark:text-stone-300">
                          <span className="truncate font-medium">
                            {w.title} ({w.workType}{w.tracks ? ` · ${w.tracks.length} pistes` : ''})
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums">{formatZoneAmount(w.priceFcfa, creatorCurrency)}</span>
                            <button
                              type="button"
                              onClick={() =>
                                editingWorkId === w.id ? setEditingWorkId(null) : handleStartEditWork(w)
                              }
                              title="Modifier cette œuvre"
                              className="text-stone-500 hover:text-[#FF6600]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteWork(w.id)}
                              title="Retirer de la boutique"
                              aria-label="Retirer ce produit de la boutique"
                              className="text-stone-500 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {editingWorkId === w.id && (
                          <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                maxLength={160}
                                value={editWorkTitle}
                                onChange={(e) => setEditWorkTitle(e.target.value)}
                                placeholder="Titre de l'œuvre *"
                                className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              />
                              {activeArtist.isCertified || w.workType === 'mixtape' || w.workType === 'album' ? (
                                <div className="space-y-0.5">
                                  <input
                                    type="number"
                                    min={MIN_WORK_PRICE_FCFA}
                                    value={editWorkPrice}
                                    onChange={(e) => setEditWorkPrice(Number(e.target.value))}
                                    placeholder="Prix FCFA"
                                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs font-mono"
                                  />
                                  <span className="block text-[10px] font-mono text-[#FF6600]">
                                    Prix modifiable · {formatZoneAmount(editWorkPrice, creatorCurrency)}
                                  </span>
                                </div>
                              ) : (
                                <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-stone-900 px-2.5 py-1.5 text-[11px] text-stone-500 flex items-center justify-between">
                                  <span>Tarif officiel</span>
                                  <strong className="font-mono">{formatZoneAmount(STANDARD_WORK_PRICES_FCFA[w.workType], creatorCurrency)}</strong>
                                </div>
                              )}
                              <input
                                type="text"
                                maxLength={160}
                                value={editWorkProjectName}
                                onChange={(e) => setEditWorkProjectName(e.target.value)}
                                placeholder="Nom du projet"
                                className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              />
                              <select
                                value={editWorkProjectGenre}
                                onChange={(e) => setEditWorkProjectGenre(e.target.value as ProjectGenre)}
                                className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              >
                                {PROJECT_GENRES.map((pg) => (
                                  <option key={pg} value={pg}>
                                    Genre : {pg}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                maxLength={80}
                                value={editWorkTxNumber}
                                onChange={(e) => setEditWorkTxNumber(e.target.value)}
                                placeholder="N° unique transaction Mobile Money / Carte"
                                className="sm:col-span-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs font-mono"
                              />
                            </div>
                            {(w.workType === 'mixtape' || w.workType === 'album') && (
                              <div className="space-y-2 rounded-xl border border-orange-500/25 bg-orange-500/5 p-2.5">
                                <p className="text-[11px] font-bold text-[#FF6600]">
                                  Gestion des titres ({w.tracks?.length || 0} pistes) — Ajouter ou retirer
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    value={newTrackTitleInput}
                                    onChange={(e) => setNewTrackTitleInput(e.target.value)}
                                    placeholder="Titre du nouveau son (optionnel)"
                                    className="flex-1 min-w-[160px] rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1 text-xs"
                                  />
                                  <label className="inline-flex items-center gap-1 rounded-lg bg-[#FF6600] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer hover:bg-[#e55c00]">
                                    <Upload className="w-3 h-3" />
                                    <span>+ Ajouter un son</span>
                                    <input
                                      type="file"
                                      accept="audio/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file) void handleAddTrackToWork(w, file);
                                      }}
                                    />
                                  </label>
                                </div>
                              </div>
                            )}
                            {w.tracks && w.tracks.length > 0 ? (
                              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                <p className="text-[11px] font-semibold text-stone-500">
                                  Pistes & Lyrics ({w.tracks.length})
                                </p>
                                {w.tracks.map((trk, tIdx) => (
                                  <div key={`${w.id}_trk_${trk.trackNumber}`} className="space-y-1 rounded-lg border border-stone-200 dark:border-stone-800 p-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 truncate">
                                        {String(trk.trackNumber).padStart(2, '0')} · {trk.title}
                                      </label>
                                      {(w.tracks?.length || 0) > 1 && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => void handleRemoveTrackFromWork(w, tIdx)}
                                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-red-500 hover:bg-red-500/10"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                          Retirer
                                        </button>
                                      )}
                                    </div>
                                    <textarea
                                      rows={2}
                                      maxLength={6000}
                                      value={editWorkTrackLyrics[tIdx] ?? ''}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditWorkTrackLyrics((prev) => {
                                          const next = [...prev];
                                          next[tIdx] = val;
                                          return next;
                                        });
                                      }}
                                      placeholder={`Paroles de la piste ${trk.trackNumber}...`}
                                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <textarea
                                rows={2}
                                maxLength={12000}
                                value={editWorkLyrics}
                                onChange={(e) => setEditWorkLyrics(e.target.value)}
                                placeholder="Paroles (Lyrics)..."
                                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              />
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveWorkEdit(w)}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#FF6600] text-white text-[11px] font-semibold"
                              >
                                <Check className="w-3 h-3" />
                                <span>Enregistrer</span>
                              </button>
                              <label className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-[#FF6600]/50 text-[#FF6600] text-[11px] font-semibold cursor-pointer hover:bg-[#FF6600]/10">
                                <span>Remplacer le fichier média</span>
                                <input
                                  type="file"
                                  accept={w.workType === 'clip' ? 'video/*' : 'audio/*'}
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file) void handleReplaceWorkMedia(w, file);
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => setEditingWorkId(null)}
                                className="px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px]"
                              >
                                Annuler
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Story 24h & Fil Actu */}
              <div className="space-y-6">
                <form
                  onSubmit={handlePublishStory}
                  className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      Story 24h (Abonnés uniquement)
                    </h3>
                    <input
                      type="color"
                      value={storyAccent}
                      onChange={(e) => setStoryAccent(e.target.value)}
                      aria-label="Couleur story"
                      className="w-8 h-8 rounded-lg border border-stone-300 dark:border-stone-700 cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
                    {([
                      { id: 'text', label: 'Message texte' },
                      { id: 'image', label: 'Image + Titre' },
                      { id: 'video', label: 'Vidéo 10s-5m' },
                    ] as const).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setStoryMediaType(m.id);
                          setStoryMediaFile(null);
                          setStoryVideoDuration(0);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold ${
                          storyMediaType === m.id
                            ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {storyMediaType !== 'text' && (
                    <>
                      <input
                        type="text"
                        required
                        placeholder="Titre de la Story *"
                        value={storyTitle}
                        onChange={(e) => setStoryTitle(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                      />
                      <label className="block rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3 cursor-pointer text-xs">
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {storyMediaFile
                            ? `${storyMediaFile.name}${storyVideoDuration ? ` (${storyVideoDuration}s)` : ''}${
                                storyTrimRange ? ` · découpe ${storyTrimRange.start}s–${storyTrimRange.end}s` : ''
                              }`
                            : storyMediaType === 'image'
                            ? 'Choisir une image depuis votre appareil *'
                            : 'Choisir une vidéo (10 secondes à 5 minutes) *'}
                        </span>
                        <input
                          type="file"
                          accept={storyMediaType === 'image' ? 'image/*' : 'video/*'}
                          onChange={handleStoryFileChange}
                          className="hidden"
                        />
                      </label>
                      {storyMediaFile && (
                        <button
                          type="button"
                          onClick={() => setEditorTarget({ target: 'story', file: storyMediaFile })}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-[#FF6600]/40 bg-[#FF6600]/10 hover:bg-[#FF6600]/20 text-[11px] font-semibold text-[#FF6600]"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {storyMediaType === 'video'
                              ? 'Modifier / Découper la vidéo Story'
                              : 'Modifier / Retoucher l’image Story'}
                          </span>
                        </button>
                      )}
                    </>
                  )}

                  <input
                    type="text"
                    required={storyMediaType === 'text'}
                    placeholder={storyMediaType === 'text' ? 'Message texte Story 24h *' : 'Légende optionnelle...'}
                    value={storyCaption}
                    onChange={(e) => setStoryCaption(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                  />
                  <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-[#A67B5B] text-white text-xs font-semibold">
                    {busy ? 'Publication...' : 'Publier la Story 24h'}
                  </button>
                  {myStories.length > 0 && (
                    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
                      <p className="text-[11px] font-semibold text-stone-500">
                        Stories publiées ({myStories.length})
                      </p>
                      {myStories.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 dark:bg-stone-950 border border-stone-100 dark:border-stone-800 px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate text-stone-700 dark:text-stone-300">{s.title}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenStoryLikesModal(s)}
                              title="Voir les personnes ayant aimé cette story"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-semibold hover:bg-rose-500/20"
                            >
                              <Heart className="w-3 h-3 fill-current" />
                              <span>{s.likesCount || 0}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStory(s.id)}
                              title="Retirer cette story"
                              aria-label="Retirer cette story"
                              className="text-stone-500 hover:text-red-500 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </form>

                <form
                  onSubmit={handlePublishPost}
                  className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3"
                >
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Fil Actu & Éven Artiste
                  </h3>

                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
                    {([
                      { id: 'text', label: 'Message texte' },
                      { id: 'image', label: 'Image + Titre' },
                      { id: 'video', label: 'Vidéo 10s-10m' },
                    ] as const).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPostMediaType(m.id);
                          setPostMediaFile(null);
                          setPostVideoDuration(0);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold ${
                          postMediaType === m.id
                            ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <input type="text" required placeholder="Titre de la publication *" value={postTitle} onChange={(e) => setPostTitle(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />

                  {postMediaType !== 'text' && (
                    <div className="space-y-2">
                      <label className="block rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3 cursor-pointer text-xs">
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {postMediaFile
                            ? `${postMediaFile.name}${postVideoDuration ? ` (${postVideoDuration}s)` : ''}`
                            : postMediaType === 'image'
                            ? 'Importer une image depuis votre appareil *'
                            : 'Importer une vidéo (10 secondes à 10 minutes) *'}
                        </span>
                        <input
                          type="file"
                          accept={postMediaType === 'image' ? 'image/*' : 'video/*'}
                          onChange={handlePostFileChange}
                          className="hidden"
                        />
                      </label>
                      {postMediaFile && (
                        <button
                          type="button"
                          onClick={() => setEditorTarget({ target: 'post', file: postMediaFile })}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-[#FF6600]/40 bg-[#FF6600]/10 hover:bg-[#FF6600]/20 text-[11px] font-semibold text-[#FF6600]"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {postMediaType === 'video'
                              ? 'Modifier / Découper la vidéo Fil Actu'
                              : 'Modifier / Retoucher l’image Fil Actu'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  <textarea rows={2} required={postMediaType === 'text'} placeholder={postMediaType === 'text' ? 'Message texte *' : 'Commentaire optionnel...'} value={postContent} onChange={(e) => setPostContent(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
                  <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold">
                    {busy ? 'Publication...' : 'Publier sur le Fil Actu'}
                  </button>

                  {myPosts.length > 0 && (
                    <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-4">
                      {myPosts.map((p) => (
                        <div key={p.id} className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold">{p.title} ({p.mediaType})</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  editingPostId === p.id ? setEditingPostId(null) : handleStartEditPost(p)
                                }
                                title="Modifier cette publication"
                                className="text-stone-400 hover:text-[#FF6600]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePost(p.id)}
                                title="Supprimer cette publication"
                                className="text-stone-400 hover:text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {editingPostId === p.id ? (
                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                maxLength={160}
                                value={editPostTitle}
                                onChange={(e) => setEditPostTitle(e.target.value)}
                                placeholder="Titre de la publication *"
                                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              />
                              <textarea
                                rows={2}
                                maxLength={2000}
                                value={editPostContent}
                                onChange={(e) => setEditPostContent(e.target.value)}
                                placeholder="Contenu / commentaire..."
                                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSavePostEdit(p)}
                                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#FF6600] text-white text-[11px] font-semibold"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Enregistrer</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPostId(null)}
                                  className="px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px]"
                                >
                                  Annuler
                                </button>
                              </div>
                            </div>
                          ) : (
                            p.content && <p className="text-xs text-stone-600 dark:text-stone-400">{p.content}</p>
                          )}
                          {(postComments[p.id] || []).map((c) => (
                            <div key={c.id} className="pl-3 border-l border-stone-300 dark:border-stone-700 space-y-1 text-xs">
                              <p>
                                <strong>{c.authorName}:</strong> {c.content}
                              </p>
                              {c.artistReply ? (
                                <p className="text-[#FF6600]">Votre réponse : {c.artistReply}</p>
                              ) : (
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="Répondre au fan..."
                                    value={replyDrafts[c.id] || ''}
                                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                                    className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2 py-1 text-xs"
                                  />
                                  <button type="button" onClick={() => handleReplyComment(p.id, c.id)} className="px-2 py-1 rounded-lg bg-[#FF6600] text-white">
                                    <MessageSquareReply className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        )
      ) : !activeOrganizer ? (
        pageLimitReached ? (
          <div className="rounded-2xl border border-amber-400/50 bg-amber-50/70 dark:bg-stone-900 p-6 sm:p-8 space-y-4 max-w-2xl">
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Limite de 1 Page par compte &amp; par appareil atteinte (1/1)
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              Un seul compte utilisateur et une seule Page sont autorisés sur cet appareil.{' '}
              {activeArtist
                ? `Votre Page Artiste « ${activeArtist.stageName} » est déjà active sur ce compte.`
                : devicePageLock
                  ? `La Page « ${devicePageLock.pageName} » est déjà liée à cet appareil.`
                  : ''}
            </p>
            {activeArtist && (
              <button
                type="button"
                onClick={() => setSection('artist')}
                className="px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
              >
                Ouvrir ma Page Artiste
              </button>
            )}
          </div>
        ) : (
        <form
          noValidate
          onSubmit={handleCreateOrganizerPage}
          className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 space-y-4 max-w-2xl"
        >
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            Créer une Page Organisateur, Société ou Entreprise
          </h3>
          <p className="text-xs text-stone-500">
            Les organisateurs d’événements, sociétés et entreprises d’Afrique de l’Ouest peuvent publier leurs événements et campagnes promotionnelles (texte, image ou vidéo 10s-10min) sur le Fil Actu (suppression automatique après 7 jours).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-stone-500 mb-1">Catégorie de Page *</label>
              <select
                value={orgCategory}
                onChange={(e) => setOrgCategory(e.target.value as OrganizerCategory)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm"
              >
                <option value="event_organizer">Organisateur d’Événements</option>
                <option value="company_enterprise">Société / Entreprise (Promo & Événements)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-500 mb-1">Pays *</label>
              <select value={orgCountry} onChange={(e) => setOrgCountry(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm">
                {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-stone-500 mb-1">Nom de l’organisation, société ou entreprise *</label>
            <input type="text" required placeholder="Ex : Abidjan Events / Ma Société" value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-stone-500 mb-1">Présentation (optionnel)</label>
            <textarea rows={3} placeholder="Présentation de votre agence, société ou offre promotionnelle..." value={orgDesc} onChange={(e) => setOrgDesc(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm" />
          </div>
          {errorMsg && (
            <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          <button type="submit" disabled={busy} className="px-6 py-3 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] disabled:opacity-60">
            {busy ? 'Création en cours...' : 'Créer la Page Organisateur / Société'}
          </button>
        </form>
        )
      ) : (
        <div className="space-y-6">
          {(() => {
            const orgTheme = getPageDesignTheme(activeOrganizer.designThemeId);
            const orgAccent = /^#[0-9A-Fa-f]{6}$/.test(activeOrganizer.accentColor || '')
              ? (activeOrganizer.accentColor as string)
              : orgTheme?.accentColor || '#FF6600';
            const orgSecondary = /^#[0-9A-Fa-f]{6}$/.test(activeOrganizer.secondaryColor || '')
              ? (activeOrganizer.secondaryColor as string)
              : orgTheme?.secondaryColor || '#A67B5B';
            return (
          <div
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden space-y-5 relative"
            style={{
              borderColor: orgTheme ? `${orgAccent}66` : undefined,
              backgroundImage: orgTheme
                ? `linear-gradient(180deg, ${orgSecondary}22 0%, transparent 220px)`
                : undefined,
            }}
          >
            <div
              className="relative h-40 sm:h-48 w-full overflow-hidden bg-stone-950"
              style={{
                background:
                  orgTheme?.gradientCss ||
                  `linear-gradient(135deg, ${orgAccent} 0%, ${orgSecondary} 100%)`,
              }}
            >
              {(activeOrganizer.bannerUrl || orgTheme?.coverImageUrl) && (
                <img
                  src={activeOrganizer.bannerUrl || orgTheme?.coverImageUrl}
                  alt={`Couverture profil de ${activeOrganizer.organizationName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <PageThemeAnimatedOverlay theme={orgTheme} />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/15" />
              <div className="absolute bottom-3 left-6 right-6 flex items-end justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center text-white font-bold text-xl ring-2 ring-white/80 shadow-lg"
                    style={{
                      background: `linear-gradient(135deg, ${orgAccent}, ${orgSecondary})`,
                    }}
                  >
                    {activeOrganizer.photoUrl ? (
                      <img
                        src={activeOrganizer.photoUrl}
                        alt={activeOrganizer.organizationName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      activeOrganizer.organizationName.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 text-white">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                        {activeOrganizer.organizationName}
                      </h3>
                      {activeOrganizer.isCertified && (
                        <BadgeCheck className="w-5 h-5 shrink-0" style={{ color: orgAccent }} />
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-black/50 text-[10px] font-semibold text-amber-200 border border-white/15">
                        {activeOrganizer.pageCategory === 'company_enterprise'
                          ? 'Société / Entreprise'
                          : 'Organisateur d’Événements'}
                      </span>
                    </div>
                    <p className="text-xs text-white/85 truncate">
                      {activeOrganizer.country} · Éligibilité : <strong>{activeOrganizer.eligibilityStatus}</strong> · Abonnement :{' '}
                      <strong>{activeOrganizer.subscriptionPlan === 'none' ? 'Aucun actif' : activeOrganizer.subscriptionPlan}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditOrganizer(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold backdrop-blur-sm border border-white/20 shrink-0 transition-colors"
                >
                  <Palette className="w-3.5 h-3.5" style={{ color: orgAccent }} />
                  <span className="hidden sm:inline">Thème & Couleurs</span>
                  <span className="sm:hidden">Thème</span>
                </button>
              </div>
            </div>

            <div className="px-6 pb-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  {activeOrganizer.certificationStatus === 'pending' && !activeOrganizer.isCertified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[11px] font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Demande de Certification en cours d’examen par {ADMIN_DISPLAY_NAME}</span>
                    </span>
                  )}
                  {activeOrganizer.description && (
                    <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xl">
                      {activeOrganizer.description}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {hasFullPreLaunchAccess &&
                    (activeOrganizer.eligibilityStatus !== 'approved' ||
                      activeOrganizer.subscriptionPlan === 'none' ||
                      !activeOrganizer.isCertified) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleActivateTestAccess('organizer')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <Check className="w-4 h-4" />
                        <span>Activer accès test complet</span>
                      </button>
                    )}
                  {!activeOrganizer.isCertified && activeOrganizer.certificationStatus !== 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRequestOrganizerCertification}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold"
                      style={{ borderColor: orgAccent, color: orgAccent }}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Demander la Certification (-5% abo)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowEditOrganizer((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                      showEditOrganizer
                        ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                        : 'border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:border-[#FF6600]'
                    }`}
                  >
                    <Pencil className="w-4 h-4" />
                    <span>Design & Modifier ma Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOrganizer((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Supprimer ma Page</span>
                  </button>
                </div>
              </div>

            {showEditOrganizer && (
              <form
                onSubmit={handleSaveOrganizerEdit}
                className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-5 bg-stone-50 dark:bg-stone-950 p-4 sm:p-5 rounded-xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold" style={{ color: editOrgAccentColor }}>
                    Personnalisation Design, Thème Annuel & Informations Organisateur / Société
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowEditOrganizer(false)}
                    className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Fermer</span>
                  </button>
                </div>

                {/* Bannière, 10 Thèmes Pyramide & Palette de couleurs */}
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4" style={{ color: editOrgAccentColor }} />
                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        Bannière, Couleurs & Thème Visuel Organisateur / Société
                      </span>
                    </div>
                    <span className="text-[11px] text-[#FF6600] font-medium">
                      Collection {CURRENT_DESIGN_SEASON_YEAR} · Renouvelée chaque année par Pyramide
                    </span>
                  </div>

                  <div
                    className="relative h-36 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-950"
                    style={{
                      background:
                        getPageDesignTheme(editOrgDesignTheme)?.gradientCss ||
                        `linear-gradient(135deg, ${editOrgAccentColor} 0%, ${editOrgSecondaryColor} 100%)`,
                    }}
                  >
                    {(editOrgBannerUrl || getPageDesignTheme(editOrgDesignTheme)?.coverImageUrl) && (
                      <img
                        src={editOrgBannerUrl || getPageDesignTheme(editOrgDesignTheme)?.coverImageUrl}
                        alt="Aperçu couverture profil & mode écran organisateur"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                    <PageThemeAnimatedOverlay theme={getPageDesignTheme(editOrgDesignTheme)} compact />
                    <div
                      className="absolute inset-0 transition-all duration-300"
                      style={{
                        background:
                          editOrgDesignThemeMode === 'day'
                            ? `linear-gradient(to top, color-mix(in srgb, ${editOrgAccentColor} 45%, rgba(255,252,248,0.88)) 0%, rgba(255,252,248,0.18) 65%, transparent 100%)`
                            : 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.28) 65%, transparent 100%)',
                      }}
                    />
                    <div
                      className={`absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between gap-2 ${
                        editOrgDesignThemeMode === 'day' ? 'text-stone-900' : 'text-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold truncate">
                          {editOrgName || activeOrganizer.organizationName}
                        </p>
                        <p
                          className={`text-[11px] truncate ${
                            editOrgDesignThemeMode === 'day' ? 'text-stone-700' : 'text-white/80'
                          }`}
                        >
                          {editOrgCategory === 'company_enterprise' ? 'Société / Entreprise' : 'Organisateur'} · {editOrgCountry}
                        </p>
                      </div>
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold text-white shrink-0"
                        style={{ backgroundColor: editOrgAccentColor }}
                      >
                        {editOrgDesignThemeMode === 'day' ? (
                          <Sun className="w-3 h-3" />
                        ) : (
                          <Moon className="w-3 h-3" />
                        )}
                        {editOrgDesignThemeMode === 'day' ? 'Mode Jour' : 'Mode Nuit'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold cursor-pointer hover:border-[#FF6600]">
                      <ImageIcon className="w-3.5 h-3.5" style={{ color: editOrgAccentColor }} />
                      <span>Importer une couverture personnalisée (16:9)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleOrganizerBannerUpload}
                        className="hidden"
                      />
                    </label>
                    {editOrgBannerUrl && (
                      <button
                        type="button"
                        onClick={() => setEditOrgBannerUrl('')}
                        className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 hover:text-red-500"
                      >
                        Revenir à la couverture du thème
                      </button>
                    )}
                  </div>

                  <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-bold text-stone-900 dark:text-stone-100">
                          14 Styles de Thème — 2 Modes (Jour &amp; Nuit)
                        </span>
                        <span className="text-[11px] font-medium text-[#FF6600]">
                          Valable pour toutes les pages Artiste et Organisateur : choisissez un visuel, un mode Jour ou Nuit et vos couleurs pour habiller la page et toutes les rubriques.
                        </span>
                      </div>
                      <div
                        className="inline-flex items-center gap-1 p-1 rounded-xl border border-stone-300/70 dark:border-stone-700 bg-stone-100 dark:bg-stone-950"
                        role="group"
                        aria-label="Choisir le mode Jour ou Nuit du thème organisateur"
                      >
                        <button
                          type="button"
                          onClick={() => setEditOrgDesignThemeMode('day')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                            editOrgDesignThemeMode === 'day'
                              ? 'text-white shadow-sm'
                              : 'text-stone-600 dark:text-stone-300 hover:opacity-80'
                          }`}
                          style={
                            editOrgDesignThemeMode === 'day'
                              ? { backgroundColor: editOrgAccentColor }
                              : undefined
                          }
                        >
                          <Sun className="w-3.5 h-3.5" />
                          <span>Mode Jour</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditOrgDesignThemeMode('night')}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                            editOrgDesignThemeMode === 'night'
                              ? 'text-white shadow-sm'
                              : 'text-stone-600 dark:text-stone-300 hover:opacity-80'
                          }`}
                          style={
                            editOrgDesignThemeMode === 'night'
                              ? { backgroundColor: editOrgAccentColor }
                              : undefined
                          }
                        >
                          <Moon className="w-3.5 h-3.5" />
                          <span>Mode Nuit</span>
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-2.5">
                      {PAGE_DESIGN_THEMES.map((theme) => {
                        const isSel = editOrgDesignTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => {
                              setEditOrgDesignTheme(theme.id);
                              setEditOrgAccentColor(theme.accentColor);
                              setEditOrgSecondaryColor(theme.secondaryColor);
                              setEditOrgBannerUrl('');
                            }}
                            aria-label="Choisir ce thème visuel"
                            className={`group relative rounded-xl overflow-hidden border-2 text-left transition-all ${
                              isSel
                                ? 'border-[#FF6600] ring-2 ring-[#FF6600]/40 scale-[1.02] shadow-lg'
                                : 'border-stone-300/70 dark:border-stone-700 hover:border-[#FF6600]/70'
                            }`}
                          >
                            <div className="relative aspect-[3/4.5] w-full overflow-hidden bg-stone-950">
                              <img
                                src={theme.coverImageUrl}
                                alt=""
                                loading="lazy"
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              {isSel && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#FF6600] text-white flex items-center justify-center shadow-md">
                                  <Check className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {editOrgDesignTheme && (
                      <button
                        type="button"
                        onClick={() => setEditOrgDesignTheme('')}
                        className="text-[11px] text-stone-500 hover:text-red-500 underline"
                      >
                        Retirer le thème visuel
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      <span className="block text-[11px] font-medium text-stone-500">
                        Palettes pré-conçues
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {ARTIST_THEME_PRESETS.map((preset) => {
                          const selected =
                            editOrgAccentColor.toLowerCase() === preset.accent.toLowerCase() &&
                            editOrgSecondaryColor.toLowerCase() === preset.secondary.toLowerCase();
                          return (
                            <button
                              key={preset.name}
                              type="button"
                              onClick={() => {
                                setEditOrgAccentColor(preset.accent);
                                setEditOrgSecondaryColor(preset.secondary);
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                                selected
                                  ? 'border-stone-900 dark:border-white bg-stone-100 dark:bg-stone-800'
                                  : 'border-stone-200 dark:border-stone-800 hover:border-stone-400'
                              }`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-sm shrink-0"
                                style={{
                                  background: `linear-gradient(135deg, ${preset.accent}, ${preset.secondary})`,
                                }}
                              />
                              <span>{preset.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-stone-500 mb-1">
                          Couleur principale
                        </label>
                        <div className="flex items-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5">
                          <input
                            type="color"
                            value={editOrgAccentColor}
                            onChange={(e) => setEditOrgAccentColor(e.target.value)}
                            className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span className="text-xs font-mono uppercase">{editOrgAccentColor}</span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-stone-500 mb-1">
                          Couleur secondaire
                        </label>
                        <div className="flex items-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5">
                          <input
                            type="color"
                            value={editOrgSecondaryColor}
                            onChange={(e) => setEditOrgSecondaryColor(e.target.value)}
                            className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span className="text-xs font-mono uppercase">{editOrgSecondaryColor}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#A67B5B] to-[#FF6600] overflow-hidden shrink-0 flex items-center justify-center text-white font-bold text-lg">
                    {editOrgPhotoUrl ? (
                      <img
                        src={editOrgPhotoUrl}
                        alt={editOrgName || 'Organisation'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      (editOrgName || activeOrganizer.organizationName).charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold cursor-pointer hover:border-[#FF6600]">
                      <Camera className="w-3.5 h-3.5 text-[#FF6600]" />
                      <span>Changer le logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleOrganizerPhotoUpload}
                        className="hidden"
                      />
                    </label>
                    {editOrgPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setEditOrgPhotoUrl('')}
                        className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 hover:text-red-500"
                      >
                        Retirer le logo
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-500 mb-1">
                      Nom de l’organisation / société *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={editOrgName}
                      onChange={(e) => setEditOrgName(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-500 mb-1">
                      Type de page *
                    </label>
                    <select
                      value={editOrgCategory}
                      onChange={(e) => setEditOrgCategory(e.target.value as OrganizerCategory)}
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                    >
                      <option value="event_organizer">Organisateur d’Événements</option>
                      <option value="company_enterprise">Société / Entreprise</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-500 mb-1">
                      Pays *
                    </label>
                    <select
                      value={editOrgCountry}
                      onChange={(e) => setEditOrgCountry(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                    >
                      {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-500 mb-1">
                    Présentation de votre agence, société ou services
                  </label>
                  <textarea
                    rows={3}
                    maxLength={800}
                    placeholder="Décrivez vos événements, produits ou offres promotionnelles..."
                    value={editOrgDesc}
                    onChange={(e) => setEditOrgDesc(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{busy ? 'Enregistrement...' : 'Enregistrer les modifications'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEditOrganizer(false)}
                    className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                  >
                    Annuler
                  </button>
                </div>
              </form>
            )}

            {confirmDeleteOrganizer && (
              <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-red-800 dark:text-red-200">
                  Confirmez la suppression définitive de votre Page Organisateur et de toutes ses annonces événementielles.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOrganizer(false)}
                    className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDeleteOrganizerPage}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                  >
                    Confirmer la suppression
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Abonnement Organisateur / Société {activeOrganizer.isCertified && '(Remise Certifié -5% appliquée)'}
              </h4>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950">
                <Globe className="w-3.5 h-3.5 text-[#FF6600]" />
                <span className="text-[11px] text-stone-500">Zone ({activeOrganizer.country}) :</span>
                <select
                  aria-label="Devise abonnement organisateur"
                  value={creatorCurrency}
                  onChange={(e) => setDisplayCurrency(e.target.value as DisplayCurrencyCode, true)}
                  className="bg-transparent text-xs font-bold text-stone-900 dark:text-stone-100 focus:outline-none"
                >
                  {SUPPORTED_DISPLAY_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-white dark:bg-stone-900">
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
                {isManualCurrency && (
                  <button
                    type="button"
                    onClick={resetZoneCurrency}
                    className="text-[10px] font-semibold text-[#FF6600] hover:underline ml-1"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ORGANIZER_SUBSCRIPTION_PLANS.map((plan) => {
                const orgQuote = calculateSubscriptionAmount(plan.id, Boolean(activeOrganizer.isCertified), 'organizer');
                return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setOrgPlan(plan.id)}
                  className={`p-3 rounded-xl border text-left ${
                    orgPlan === plan.id ? 'border-[#FF6600] bg-[#FF6600]/10' : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div className="text-xs text-stone-500">{plan.label}</div>
                  <div className="text-sm font-bold font-mono">{formatZoneAmount(orgQuote.finalPriceFcfa, creatorCurrency)}</div>
                  {creatorCurrency !== 'XOF' && (
                    <div className="text-[10px] font-mono text-stone-500">
                      Base : {formatFcfa(orgQuote.finalPriceFcfa)}
                    </div>
                  )}
                  {orgQuote.discountFcfa > 0 && (
                    <div className="text-[11px] text-[#FF6600] line-through font-mono">
                      {formatZoneAmount(orgQuote.basePriceFcfa, creatorCurrency)}
                    </div>
                  )}
                </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <PaymentOperatorBadge operator={orgOperator} size="sm" />
              <select value={orgOperator} onChange={(e) => setOrgOperator(e.target.value as PaymentOperator)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs">
                {PAYMENT_OPERATOR_GROUPS.map((grp) => (
                  <optgroup key={grp.id} label={grp.title}>
                    {grp.operators.map((op) => (
                      <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={handlePayOrganizerSubscription}
                className="px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busy && orgSubFeedback.phase === 'processing'
                  ? 'Traitement sécurisé...'
                  : `Activer l’abonnement (${formatZoneAmount(calculateSubscriptionAmount(orgPlan, Boolean(activeOrganizer.isCertified), 'organizer').finalPriceFcfa, creatorCurrency)})`}
              </button>
            </div>
            <PaymentRequestStatus feedback={orgSubFeedback} />
            </div>
          </div>
            );
          })()}

          <form
            onSubmit={handlePublishAnnouncement}
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <CalendarPlus className="w-5 h-5 text-[#FF6600]" />
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Fil Actu, Événements & Promotions Entreprise (visible 7 jours)
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
                <button
                  type="button"
                  onClick={() => setAnnType('event')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                    annType === 'event'
                      ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  Événement / Concert
                </button>
                <button
                  type="button"
                  onClick={() => setAnnType('company_promo')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                    annType === 'company_promo'
                      ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  Promotion Société / Entreprise
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
                {([
                  { id: 'text', label: 'Message texte' },
                  { id: 'image', label: 'Image + Titre' },
                  { id: 'video', label: 'Vidéo 10s-10m' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setAnnMediaType(m.id);
                      setAnnMediaFile(null);
                      setAnnVideoDuration(0);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                      annMediaType === m.id
                        ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder={
                  annType === 'company_promo'
                    ? 'Titre de la campagne / promotion *'
                    : 'Titre de l’événement *'
                }
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder={
                  annType === 'company_promo'
                    ? 'Période de validité (ex: Du 15 au 22 Déc) *'
                    : 'Date & heure (ex: 24 Déc 2026, 20h) *'
                }
                value={annDate}
                onChange={(e) => setAnnDate(e.target.value)}
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder={
                  annType === 'company_promo'
                    ? 'Ville / Point de vente / Site web *'
                    : 'Lieu / Salle *'
                }
                value={annLocation}
                onChange={(e) => setAnnLocation(e.target.value)}
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
              <select value={annCountry} onChange={(e) => setAnnCountry(e.target.value)} className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm">
                {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {annMediaType !== 'text' && (
              <label className="block rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3 cursor-pointer text-xs">
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {annMediaFile
                    ? `${annMediaFile.name}${annVideoDuration ? ` (${annVideoDuration}s)` : ''}`
                    : annMediaType === 'image'
                    ? 'Importer une affiche / visuel depuis votre appareil *'
                    : 'Importer un spot vidéo (10 secondes à 10 minutes) *'}
                </span>
                <input
                  type="file"
                  accept={annMediaType === 'image' ? 'image/*' : 'video/*'}
                  onChange={handleAnnFileChange}
                  className="hidden"
                />
              </label>
            )}

            <input
              type="text"
              required
              placeholder={
                annType === 'company_promo'
                  ? 'Offre / Prix promo (ex: -20% sur nos packs · Livraison offerte) *'
                  : 'Grille tarifaire tickets (ex: Standard 5 000 F · VIP 15 000 F) *'
              }
              value={annPricing}
              onChange={(e) => setAnnPricing(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
            />
            <textarea rows={3} required={annMediaType === 'text'} placeholder="Description promotionnelle *" value={annDesc} onChange={(e) => setAnnDesc(e.target.value)} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold">
              {busy ? 'Diffusion en cours...' : 'Publier l’annonce (durée 7 jours)'}
            </button>

            {myAnnouncements.length > 0 && (
              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
                {myAnnouncements.map((a) => (
                  <div key={a.id} className="text-xs flex justify-between text-stone-700 dark:text-stone-300">
                    <span>{a.title} ({a.location})</span>
                    <span>Expire le {formatShortDate(a.expiresAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      )}
      </div>

      {editorTarget && (
        <MediaEditorModal
          file={editorTarget.file}
          mode={editorTarget.target}
          minVideoSeconds={10}
          maxVideoSeconds={editorTarget.target === 'story' ? 300 : 600}
          onCancel={() => setEditorTarget(null)}
          onApply={handleApplyMediaEdit}
        />
      )}

      {storyLikesModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setStoryLikesModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                  Mentions J’aime · {storyLikesModal.story.title}
                </h4>
                <p className="text-[11px] text-stone-500">
                  Visible uniquement par votre page artiste et PY bLOOd.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStoryLikesModal(null)}
                className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {storyLikesModal.loading ? (
              <p className="text-xs text-stone-500">Chargement...</p>
            ) : storyLikesModal.likers.length === 0 ? (
              <p className="text-xs text-stone-500">Aucune mention J’aime enregistrée pour cette Story.</p>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-1.5">
                {storyLikesModal.likers.map((l) => (
                  <div
                    key={l.uid}
                    className="flex items-center justify-between rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800 dark:text-stone-200">
                      <Heart className="w-3.5 h-3.5 text-rose-500 fill-current" />
                      {l.displayName}
                    </span>
                    <span className="text-[10px] text-stone-500">
                      {l.createdAt ? formatShortDate(l.createdAt) : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
