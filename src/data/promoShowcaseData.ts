import imgBioFantoma from '../assets/images/artist_portrait_bio_fantoma_1798386105923.jpg';
import imgNoposso from '../assets/images/artist_portrait_noposso_lilpouke_1798386105780.jpg';
import imgBogolo from '../assets/images/artist_portrait_bogolo_danis_1798386105951.jpg';
import imgRicardo from '../assets/images/artist_portrait_ricardo_dovih_1798386106330.jpg';
import imgCoverMix from '../assets/images/cover_mix_projet_urban_1798386106839.jpg';
import imgCoverAlbum from '../assets/images/cover_album_horizon_gold_1798386107100.jpg';
import imgAya from '../assets/images/promo_fake_artist_aya_1797893687710.jpg';
import imgKalyx from '../assets/images/promo_fake_artist_kalyx_1797893686500.jpg';
import imgCompanyStudio from '../assets/images/promo_fake_company_studio_1797893688720.jpg';
import imgConcert from '../assets/images/promo_fake_organizer_concert_1797893687458.jpg';
import imgAbidjan from '../assets/images/launch_3d_abidjan_1798123243062.jpg';
import imgStudio3d from '../assets/images/launch_3d_studio_1798123244650.jpg';
import imgBoutique from '../assets/images/ad_visual_boutique_1798123258954.jpg';
import imgGalerie from '../assets/images/ad_visual_galerie_1798123243404.jpg';
import imgPages from '../assets/images/ad_visual_pages_1798123258575.jpg';
import imgDevices from '../assets/images/promo_poster_devices_2_1797893686602.jpg';
import imgLaunchPoster from '../assets/images/promo_poster_lancement_1_1797893685630.jpg';
import imgHero from '../assets/images/pyramide_showcase_hero_1797763971101.jpg';

export interface PromoPrototypeArtist {
  id: string;
  rank: number;
  name: string;
  genre: string;
  city: string;
  streams: number;
  sales: number;
  followers: number;
  accent: string;
  initials: string;
  avatarUrl: string;
  mixCoverUrl: string;
  albumCoverUrl: string;
  storyTitle: string;
  storyCaption: string;
  feedTitle: string;
  feedText: string;
  mixProjectTitle: string;
  mixPriceFcfa: number;
  albumTitle: string;
  albumPriceFcfa: number;
  discBadge?: 'Or' | 'Platine' | null;
}

export interface PromoPartnerOrg {
  name: string;
  monogram: string;
  category: 'Télécom & Mobile Money' | 'Énergie & Banque' | 'Institutions & Billetterie' | 'Labels & Médias';
  color: string;
  bgTint: string;
  textColor?: string;
  tag: string;
}

export interface PromoSlideScene {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  badge?: string;
  showPartnersStrip?: boolean;
  showArtistsStrip?: boolean;
}

export const PROMO_PROTOTYPE_ARTISTS: PromoPrototypeArtist[] = [
  {
    id: 'bio-fantoma',
    rank: 1,
    name: 'Bio Fantôma',
    genre: 'Rap Ivoirien · Biama',
    city: 'Abidjan',
    streams: 48200,
    sales: 620,
    followers: 3420,
    accent: '#FF6600',
    initials: 'BF',
    avatarUrl: imgBioFantoma,
    mixCoverUrl: imgCoverMix,
    albumCoverUrl: imgCoverAlbum,
    storyTitle: 'Session studio nocturne',
    storyCaption: 'Nouvel extrait disponible ce week-end sur la Galerie PY.',
    feedTitle: 'Coulisses du projet à venir',
    feedText: 'Merci à toute la famille pour les premiers retours sur le Projet Mix #01.',
    mixProjectTitle: 'Projet Mix #01 — Session Nocturne',
    mixPriceFcfa: 500,
    albumTitle: 'Album #01 — Horizon Urbain',
    albumPriceFcfa: 1000,
    discBadge: 'Or',
  },
  {
    id: 'noposso',
    rank: 2,
    name: 'Noposso',
    genre: 'Afro-Drill · Street',
    city: 'Yopougon',
    streams: 41600,
    sales: 540,
    followers: 2890,
    accent: '#A67B5B',
    initials: 'NP',
    avatarUrl: imgNoposso,
    mixCoverUrl: imgStudio3d,
    albumCoverUrl: imgCoverMix,
    storyTitle: 'Teaser visuel 15s',
    storyCaption: 'Enregistrement du clip officiel · Sortie très bientôt.',
    feedTitle: 'Rendez-vous scène ouverte',
    feedText: 'On se retrouve bientôt avec les équipes locales pour la présentation live.',
    mixProjectTitle: 'Projet Mix #02 — Rue & Mélodie',
    mixPriceFcfa: 500,
    albumTitle: 'Album #02 — Code de Nuit',
    albumPriceFcfa: 1000,
    discBadge: 'Or',
  },
  {
    id: 'lil-pouke',
    rank: 3,
    name: 'Lil Pouke',
    genre: 'Drill · Afro-Trap',
    city: 'Locodjro',
    streams: 37400,
    sales: 490,
    followers: 2540,
    accent: '#EA580C',
    initials: 'LP',
    avatarUrl: imgKalyx,
    mixCoverUrl: imgAbidjan,
    albumCoverUrl: imgCoverAlbum,
    storyTitle: 'Backstage répétition',
    storyCaption: 'La nouvelle vibe est prête sur Pyramide.',
    feedTitle: 'Catalogue enrichi',
    feedText: 'Toutes les pistes sont désormais regroupées dans la Galerie PY.',
    mixProjectTitle: 'Projet Mix #03 — Cadence Nord',
    mixPriceFcfa: 500,
    albumTitle: 'Album #03 — Ligne Directe',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'bogolo-bigkey',
    rank: 4,
    name: 'Bogolo Bigkey',
    genre: 'Coupé-Décalé · Biama',
    city: 'Abobo',
    streams: 33900,
    sales: 430,
    followers: 2180,
    accent: '#D97706',
    initials: 'BB',
    avatarUrl: imgBogolo,
    mixCoverUrl: imgCoverAlbum,
    albumCoverUrl: imgConcert,
    storyTitle: 'Ambiance studio live',
    storyCaption: 'Instru Biama bien dosé pour ouvrir la saison.',
    feedTitle: 'Nouvelle série en préparation',
    feedText: 'Retrouvez les extraits et stories exclusives réservées aux abonnés.',
    mixProjectTitle: 'Projet Mix #04 — Rythme Brut',
    mixPriceFcfa: 500,
    albumTitle: 'Album #04 — Vibration Sud',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'danis-allboy',
    rank: 5,
    name: 'Danis Allboy',
    genre: 'Afro-Pop · Mélodie',
    city: 'Cocody',
    streams: 29500,
    sales: 375,
    followers: 1960,
    accent: '#B45309',
    initials: 'DA',
    avatarUrl: imgAya,
    mixCoverUrl: imgGalerie,
    albumCoverUrl: imgCoverMix,
    storyTitle: 'Balance son du jour',
    storyCaption: 'Premier aperçu de la pochette officielle.',
    feedTitle: 'Annonce calendrier',
    feedText: 'Les dates de showcase arrivent dans la rubrique Événements.',
    mixProjectTitle: 'Projet Mix #05 — Écho Libre',
    mixPriceFcfa: 500,
    albumTitle: 'Album #05 — Sans Détour',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'ricardo',
    rank: 6,
    name: 'Ricardo',
    genre: 'Afro-RnB · Trap Soul',
    city: 'Marcory',
    streams: 25800,
    sales: 320,
    followers: 1740,
    accent: '#9A3412',
    initials: 'RC',
    avatarUrl: imgRicardo,
    mixCoverUrl: imgCompanyStudio,
    albumCoverUrl: imgCoverAlbum,
    storyTitle: 'Voix & guitare acoustique',
    storyCaption: 'Petit moment calme avant la grande ouverture.',
    feedTitle: 'Projet acoustique en approche',
    feedText: 'Un format court pour remercier les premiers soutiens de la page.',
    mixProjectTitle: 'Projet Mix #06 — Couleur Soir',
    mixPriceFcfa: 500,
    albumTitle: 'Album #06 — Lumière Froide',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'dovih',
    rank: 7,
    name: 'Dovih',
    genre: 'Urbain · Rap Mélodique',
    city: 'Treichville',
    streams: 22100,
    sales: 280,
    followers: 1520,
    accent: '#C2410C',
    initials: 'DV',
    avatarUrl: imgBioFantoma,
    mixCoverUrl: imgBoutique,
    albumCoverUrl: imgStudio3d,
    storyTitle: 'Séance photo cover',
    storyCaption: 'Nouvelle identité visuelle sur la plateforme.',
    feedTitle: 'Cap franchi cette semaine',
    feedText: 'Merci aux abonnés qui partagent nos titres dans la Galerie PY.',
    mixProjectTitle: 'Projet Mix #07 — Passage Secret',
    mixPriceFcfa: 500,
    albumTitle: 'Album #07 — Double Face',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'og-contana',
    rank: 8,
    name: 'OG Contana',
    genre: 'Trap · Drill',
    city: 'Koumassi',
    streams: 19400,
    sales: 245,
    followers: 1310,
    accent: '#92400E',
    initials: 'OC',
    avatarUrl: imgNoposso,
    mixCoverUrl: imgCoverMix,
    albumCoverUrl: imgAbidjan,
    storyTitle: 'Mixage final',
    storyCaption: 'Derniers réglages avant la mise en boutique.',
    feedTitle: 'Freestyle bloc inédit',
    feedText: 'Disponible très prochainement dans la section Mix Projet.',
    mixProjectTitle: 'Projet Mix #08 — Zone Active',
    mixPriceFcfa: 500,
    albumTitle: 'Album #08 — Plein Phare',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'sley',
    rank: 9,
    name: 'Sley',
    genre: 'Afro-Fusion · Biama',
    city: 'Bouaké',
    streams: 16200,
    sales: 205,
    followers: 1120,
    accent: '#78350F',
    initials: 'SL',
    avatarUrl: imgBogolo,
    mixCoverUrl: imgHero,
    albumCoverUrl: imgCoverAlbum,
    storyTitle: 'Instant studio',
    storyCaption: 'Couplet posé sur une instru Biama toute fraîche.',
    feedTitle: 'Nouvelle page officielle',
    feedText: 'Abonnez-vous pour suivre toutes les stories 24h et actualités.',
    mixProjectTitle: 'Projet Mix #09 — Vent Nouveau',
    mixPriceFcfa: 500,
    albumTitle: 'Album #09 — Mémoire Vive',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
  {
    id: 'ponyto',
    rank: 10,
    name: 'Ponyto',
    genre: 'Rap · Freestyle Bloc',
    city: 'San-Pédro',
    streams: 13500,
    sales: 168,
    followers: 940,
    accent: '#7C2D12',
    initials: 'PN',
    avatarUrl: imgRicardo,
    mixCoverUrl: imgLaunchPoster,
    albumCoverUrl: imgCoverMix,
    storyTitle: 'Prise unique micro',
    storyCaption: 'Direct et authentique — bientôt en boutique.',
    feedTitle: 'Premier projet en ligne',
    feedText: 'Soutenez la scène émergente via Mobile Money et carte bancaire.',
    mixProjectTitle: 'Projet Mix #10 — Premier Acte',
    mixPriceFcfa: 500,
    albumTitle: 'Album #10 — Traces d’Or',
    albumPriceFcfa: 1000,
    discBadge: null,
  },
];

export const PROMO_PARTNERS_LIST: PromoPartnerOrg[] = [
  { name: 'Orange', monogram: 'OR', category: 'Télécom & Mobile Money', color: '#FF7900', bgTint: 'rgba(255,121,0,0.16)', tag: 'Opérateur · Orange Money' },
  { name: 'MTN', monogram: 'MTN', category: 'Télécom & Mobile Money', color: '#FFCB05', bgTint: 'rgba(255,203,5,0.16)', textColor: '#111827', tag: 'Opérateur · MTN MoMo' },
  { name: 'Moov', monogram: 'MV', category: 'Télécom & Mobile Money', color: '#0066B3', bgTint: 'rgba(0,102,179,0.2)', tag: 'Opérateur · Moov Money' },
  { name: 'Wave', monogram: 'WV', category: 'Télécom & Mobile Money', color: '#1DC4FF', bgTint: 'rgba(29,196,255,0.18)', textColor: '#042f45', tag: 'Paiement instantané' },
  { name: 'Betclic', monogram: 'BC', category: 'Énergie & Banque', color: '#D21F2B', bgTint: 'rgba(210,31,43,0.18)', tag: 'Annonceur / Sport' },
  { name: 'CIE', monogram: 'CIE', category: 'Énergie & Banque', color: '#F37021', bgTint: 'rgba(243,112,33,0.18)', tag: 'Énergie Côte d’Ivoire' },
  { name: 'SODECI', monogram: 'SD', category: 'Énergie & Banque', color: '#0072BC', bgTint: 'rgba(0,114,188,0.18)', tag: 'Distribution Eau CI' },
  { name: 'Orabank', monogram: 'OB', category: 'Énergie & Banque', color: '#00843D', bgTint: 'rgba(0,132,61,0.18)', tag: 'Groupe bancaire' },
  { name: 'Burida', monogram: 'BU', category: 'Institutions & Billetterie', color: '#7C3AED', bgTint: 'rgba(124,58,237,0.18)', tag: 'Droits d’auteur CI' },
  { name: 'Tikerama', monogram: 'TK', category: 'Institutions & Billetterie', color: '#EA580C', bgTint: 'rgba(234,88,12,0.2)', tag: 'Billetterie & Concerts' },
  { name: 'Boss Prod', monogram: 'BP', category: 'Labels & Médias', color: '#B91C1C', bgTint: 'rgba(185,28,28,0.2)', tag: 'Label & Production' },
  { name: 'Biama Show', monogram: 'BS', category: 'Labels & Médias', color: '#D97706', bgTint: 'rgba(217,119,6,0.2)', tag: 'Événements & Live' },
  { name: 'Showbiz Ivoire', monogram: 'SI', category: 'Labels & Médias', color: '#B45309', bgTint: 'rgba(180,83,9,0.2)', tag: 'Média Culturel' },
  { name: 'Trace Ivoire', monogram: 'TI', category: 'Labels & Médias', color: '#E11D48', bgTint: 'rgba(225,29,72,0.2)', tag: 'Chaîne TV & Promotion' },
];

export const PASS_PUB_CAMPAIGNS = [
  {
    id: 'pub-pass-1',
    badge: 'Offre Pass Pub #1 · Confort d’écoute',
    title: 'Écoutez la musique sans aucune interruption',
    subtitle:
      'Activez le Pass Sans Pub Pyramide pour profiter de vos artistes, extraits, Mix Projets, Albums et Radio PY en toute fluidité.',
    priceTag: 'Offre Découverte · 1 000 FCFA / 7 jours',
    perks: [
      'Zéro bannière et zéro coupure publicitaire dans l’application',
      'Navigation ultra-fluide entre Accueil, Boutique et Galerie PY',
      'Accès continu à Radio PY et aux stories exclusives des artistes suivis',
      'Activation instantanée via Orange Money, MTN MoMo, Moov Money, Wave ou Carte',
    ],
    ctaText: 'Découvrir le Pass Sans Pub',
  },
  {
    id: 'pub-pass-2',
    badge: 'Offre Pass Pub #2 · Visibilité 7 jours',
    title: 'Propulsez vos artistes, concerts et marques devant toute la communauté',
    subtitle:
      'Diffusez vos affiches, spots vidéo et campagnes officielles sous la bannière principale pendant 7 jours complets.',
    priceTag: 'Pack Campagne Lancement · -20% ouverture',
    perks: [
      'Exposition directe auprès des fans, créateurs et organisateurs',
      'Compatible Concerts, Festivals, Mix Projets, Albums et Sociétés',
      'Format image, texte ou vidéo 10s–10m modifiable avant publication',
      'Lien direct vers votre page officielle ou billetterie partenaire',
    ],
    ctaText: 'Lancer ma campagne sur Pyramide',
  },
  {
    id: 'pub-pass-3',
    badge: 'Offre Pass Pub #3 · Pack Lancement Tout-en-Un',
    title: 'Tout l’écosystème Pyramide à tarif préférentiel d’ouverture',
    subtitle:
      'Combinez Pass Sans Pub, mise en avant Boutique et accompagnement promotionnel avec nos partenaires locaux.',
    priceTag: 'Offre Spéciale Ouverture · Places limitées',
    perks: [
      'Mix Projet à 500 FCFA et Album à 1 000 FCFA (prix modifiables par l’artiste)',
      'Certification honorifique de vitrine (Or, Platine, Diamant) pour valoriser les exploits',
      'Contrats de répartition transparents Label & Indépendant intégrés',
      'Paiements locaux rapides, sécurisés et accessibles sur mobile et ordinateur',
    ],
    ctaText: 'Profiter des offres d’ouverture',
  },
] as const;

export const PROMO_SLIDESHOW_SCENES: Record<string, PromoSlideScene[]> = {
  'pub-ouverture-1': [
    {
      id: 'o1-1',
      kicker: 'Ouverture Officielle · Abidjan',
      title: 'La scène urbaine passe au niveau supérieur',
      subtitle: 'Bienvenue sur Pyramide bL💿📀d, la nouvelle maison des artistes et passionnés.',
      imageUrl: imgAbidjan,
      badge: 'SPOT 60S · VOIX IVOIRIENNE',
    },
    {
      id: 'o1-2',
      kicker: 'Top 10 Officiel',
      title: '10 profils artistes dès l’ouverture',
      subtitle: 'Bio Fantôma, Noposso, Lil Pouke, Bogolo Bigkey, Danis Allboy, Ricardo, Dovih, OG Contana, Sley & Ponyto.',
      imageUrl: imgBioFantoma,
      showArtistsStrip: true,
    },
    {
      id: 'o1-3',
      kicker: 'Stories 24h & Fil d’actu',
      title: 'Des coulisses authentiques aux couleurs Pyramide',
      subtitle: 'Suivez les artistes, aimez leurs stories et ne ratez aucune sortie.',
      imageUrl: imgPages,
    },
    {
      id: 'o1-4',
      kicker: 'Boutique & Galerie PY',
      title: 'Mix Projet 500 FCFA · Album 1 000 FCFA',
      subtitle: 'Soutenez vos talents directement et écoutez vos projets hors-ligne.',
      imageUrl: imgCoverMix,
    },
    {
      id: 'o1-5',
      kicker: 'Écosystème local',
      title: '14 enseignes, labels & médias réunis',
      subtitle: 'Orange, MTN, Moov, Wave, Betclic, CIE, SODECI, Orabank, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire & Trace Ivoire.',
      imageUrl: imgConcert,
      showPartnersStrip: true,
    },
    {
      id: 'o1-6',
      kicker: 'C’est ouvert maintenant',
      title: 'Venez vivre la musique autrement',
      subtitle: 'Rejoignez Pyramide bL💿📀d sur mobile et ordinateur.',
      imageUrl: imgLaunchPoster,
      badge: 'REJOINDRE MAINTENANT',
    },
  ],
  'pub-ouverture-2': [
    {
      id: 'o2-1',
      kicker: 'Boutique & Galerie PY',
      title: 'Votre musique urbaine en un clic',
      subtitle: 'Découvrez un catalogue propre, organisé par artiste et par projet.',
      imageUrl: imgBoutique,
      badge: 'SPOT 60S · BOUTIQUE',
    },
    {
      id: 'o2-2',
      kicker: 'Covers exclusives',
      title: '10 artistes prêts à être découverts',
      subtitle: 'Des pochettes uniques pour chaque Mix Projet et chaque Album.',
      imageUrl: imgCoverAlbum,
      showArtistsStrip: true,
    },
    {
      id: 'o2-3',
      kicker: 'Tarifs accessibles',
      title: '500 F le Mix Projet · 1 000 F l’Album',
      subtitle: 'Paiement instantané par Orange Money, MTN MoMo, Moov Money, Wave ou Carte.',
      imageUrl: imgGalerie,
    },
    {
      id: 'o2-4',
      kicker: 'Classements & Vitrine Disc',
      title: 'Chaque écoute et chaque vente compte',
      subtitle: 'Suivez les progrès vers les vitrines honorifiques Or, Platine & Diamant.',
      imageUrl: imgStudio3d,
    },
    {
      id: 'o2-5',
      kicker: 'Partenaires & Acteurs culturels',
      title: 'Un réseau de confiance autour des artistes',
      subtitle: 'Opérateurs, billetteries, labels et chaînes TV dans un même écosystème.',
      imageUrl: imgCompanyStudio,
      showPartnersStrip: true,
    },
    {
      id: 'o2-6',
      kicker: 'Disponible aujourd’hui',
      title: 'Soutenez la culture ivoirienne dès maintenant',
      subtitle: 'Explorez la Boutique et créez votre Galerie PY.',
      imageUrl: imgDevices,
      badge: 'OUVRIR LA BOUTIQUE',
    },
  ],
  'pub-ouverture-3': [
    {
      id: 'o3-1',
      kicker: 'Vision Culturelle',
      title: 'Un écrin à la hauteur de la musique africaine',
      subtitle: 'Artistes, fans, organisateurs et grandes entreprises connectés ensemble.',
      imageUrl: imgHero,
      badge: 'SPOT 60S · ÉCOSYSTÈME',
    },
    {
      id: 'o3-2',
      kicker: 'La scène d’aujourd’hui',
      title: 'Bio Fantôma jusqu’à Ponyto',
      subtitle: 'Des talents authentiques avec leurs stories, classements et projets.',
      imageUrl: imgNoposso,
      showArtistsStrip: true,
    },
    {
      id: 'o3-3',
      kicker: '14 Partenaires & Sociétés',
      title: 'Les grands noms de la région représentés',
      subtitle: 'Orange, MTN, Moov, Wave, Betclic, CIE, SODECI, Orabank, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire, Trace Ivoire.',
      imageUrl: imgConcert,
      showPartnersStrip: true,
    },
    {
      id: 'o3-4',
      kicker: 'Contrats clairs & pros',
      title: 'Répartition transparente Label & Indépendant',
      subtitle: 'Droits protégés, suivi clair et Radio PY pour faire vibrer la communauté.',
      imageUrl: imgStudio3d,
    },
    {
      id: 'o3-5',
      kicker: 'Mobile & Ordinateur',
      title: 'Une expérience fluide partout',
      subtitle: 'Stories, Fil d’actu, Boutique et écoute hors-ligne dans votre poche.',
      imageUrl: imgDevices,
    },
    {
      id: 'o3-6',
      kicker: 'Écrivons la suite ensemble',
      title: 'Votre place est sur Pyramide bL💿📀d',
      subtitle: 'Créateurs, promoteurs et mélomanes : bienvenue à la maison.',
      imageUrl: imgAbidjan,
      badge: 'ENTRER DANS PYRAMIDE',
    },
  ],
  'pub-pass-1': [
    {
      id: 'p1-1',
      kicker: 'Pass Sans Pub · Offre 1/3',
      title: 'Zéro coupure, 100% musique',
      subtitle: 'Profitez de Pyramide bL💿📀d sans aucune bannière publicitaire.',
      imageUrl: imgStudio3d,
      badge: '1 000 FCFA / 7 JOURS',
    },
    {
      id: 'p1-2',
      kicker: 'Vos artistes non-stop',
      title: 'Suivez les 10 profils sans interruption',
      subtitle: 'Stories 24h, Fil d’actu, extraits et découvertes en continu.',
      imageUrl: imgBogolo,
      showArtistsStrip: true,
    },
    {
      id: 'p1-3',
      kicker: 'Radio PY & Galerie',
      title: 'Navigation ultra-fluide',
      subtitle: 'Passez de l’Accueil à votre Galerie PY en un éclair.',
      imageUrl: imgGalerie,
    },
    {
      id: 'p1-4',
      kicker: 'Activation immédiate',
      title: 'Payez avec votre moyen habituel',
      subtitle: 'Orange Money, MTN MoMo, Moov Money, Wave ou Carte bancaire.',
      imageUrl: imgBoutique,
    },
    {
      id: 'p1-5',
      kicker: 'Écosystème Abidjan',
      title: 'Toute la culture au creux de la main',
      subtitle: 'Découvrez les pages officielles et événements partenaires.',
      imageUrl: imgAbidjan,
      showPartnersStrip: true,
    },
    {
      id: 'p1-6',
      kicker: 'Écoutez la différence',
      title: 'Activez votre Pass Sans Pub maintenant',
      subtitle: 'Un confort d’écoute premium pour toute votre semaine.',
      imageUrl: imgHero,
      badge: 'ACTIVER LE PASS',
    },
  ],
  'pub-pass-2': [
    {
      id: 'p2-1',
      kicker: 'Pass Pub Visibilité · Offre 2/3',
      title: 'Faites voir votre projet à toute la communauté',
      subtitle: 'Affiches et vidéos diffusées sous la bannière principale pendant 7 jours.',
      imageUrl: imgConcert,
      badge: '-20% LANCEMENT',
    },
    {
      id: 'p2-2',
      kicker: 'Format sur mesure',
      title: 'Image, texte ou spot vidéo 10s à 10 min',
      subtitle: 'Retouchez vos visuels avant publication pour un rendu professionnel.',
      imageUrl: imgDevices,
    },
    {
      id: 'p2-3',
      kicker: 'Audience musicale engagée',
      title: 'Touchez fans, artistes et promoteurs',
      subtitle: 'Idéal pour sorties de Mix Projet, Albums, concerts et marques.',
      imageUrl: imgRicardo,
      showArtistsStrip: true,
    },
    {
      id: 'p2-4',
      kicker: 'Lien direct billetterie',
      title: 'Convertissez vos vues en tickets et écoutes',
      subtitle: 'Connectez votre page officielle ou billetterie partenaire.',
      imageUrl: imgCompanyStudio,
      showPartnersStrip: true,
    },
    {
      id: 'p2-5',
      kicker: 'Visibilité garantie 7j',
      title: 'Une exposition claire et transparente',
      subtitle: 'Des campagnes maîtrisées pour propulser chaque événement.',
      imageUrl: imgPages,
    },
    {
      id: 'p2-6',
      kicker: 'Lancez votre campagne',
      title: 'Faites rayonner votre nom sur Pyramide',
      subtitle: 'Profitez du tarif réduit spécial ouverture dès aujourd’hui.',
      imageUrl: imgLaunchPoster,
      badge: 'LANCER MA CAMPAGNE',
    },
  ],
  'pub-pass-3': [
    {
      id: 'p3-1',
      kicker: 'Pack Lancement · Offre 3/3',
      title: 'Tout l’écosystème à tarif préférentiel',
      subtitle: 'Offre spéciale d’ouverture — places limitées.',
      imageUrl: imgLaunchPoster,
      badge: 'PACK TOUT-EN-UN',
    },
    {
      id: 'p3-2',
      kicker: 'Boutique & Galerie',
      title: 'Mix Projet 500 F · Album 1 000 F',
      subtitle: 'Vendez et écoutez en toute simplicité avec vos covers uniques.',
      imageUrl: imgCoverAlbum,
      showArtistsStrip: true,
    },
    {
      id: 'p3-3',
      kicker: 'Contrats & Transparence',
      title: 'Label & Indépendant respectés',
      subtitle: 'Répartition claire des revenus et vitrine honorifique Disc.',
      imageUrl: imgCoverMix,
    },
    {
      id: 'p3-4',
      kicker: 'Écoute sans pub & Radio PY',
      title: 'Un confort premium pour chaque fan',
      subtitle: 'Zéro coupure entre vos stories et vos morceaux favoris.',
      imageUrl: imgStudio3d,
    },
    {
      id: 'p3-5',
      kicker: '14 partenaires représentés',
      title: 'Une dynamique collective unique',
      subtitle: 'Orange, MTN, Moov, Wave, Betclic, CIE, SODECI, Orabank, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire & Trace Ivoire.',
      imageUrl: imgAbidjan,
      showPartnersStrip: true,
    },
    {
      id: 'p3-6',
      kicker: 'Entrez dans la pyramide',
      title: 'Profitez des offres d’ouverture aujourd’hui',
      subtitle: 'Rejoignez Pyramide bL💿📀d maintenant.',
      imageUrl: imgHero,
      badge: 'DÉCOUVRIR L’OFFRE',
    },
  ],
};
