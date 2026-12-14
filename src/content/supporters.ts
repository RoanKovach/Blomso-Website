/**
 * Centralized list of partners and program relationships.
 *
 * This is the single source of truth for the "Trust" band.
 * Band: partners (official), programs (membership), ecosystem (accelerators).
 */

export type SupporterBand = "partners" | "programs" | "ecosystem";

export interface Supporter {
  id: string;
  name: string;
  /** Optional link to the organisation's homepage. */
  href?: string;
  /** Band for three-column layout: partners | programs | ecosystem */
  band: SupporterBand;
  /** Path to logo image served from /public/partners/. */
  logo: string;
  /** True for logos with white/light artwork needing inversion on light backgrounds. */
  invertOnLight?: boolean;
  /** Optional accessible label override (e.g. for founder-affiliation context). */
  ariaLabel?: string;
  /** Short relationship label (e.g. "Lab partner", "Program member"). */
  relationshipLabel?: string;
  /**
   * Id of another supporter to render beside this one as a single unit, under
   * one shared caption. Set together with `caption`; the referenced supporter is
   * not shown again on its own.
   */
  pairWithId?: string;
  /** Visible caption shown under this unit (used with `pairWithId`). */
  caption?: string;
  /** Temporarily suppress public display pending marketing approval. */
  hidden?: boolean;
}

const allSupporters: Supporter[] = [
  {
    id: "brookside-laboratories",
    hidden: true, // Restore only after mutual marketing approval.
    name: "Brookside Laboratories",
    href: "https://www.blinc.com/",
    band: "partners",
    logo: "/partners/Brookside_Amplify_Horizontal-1920w.png",
    relationshipLabel: "Lab partner",
  },
  {
    // The seal is paired with the Techstars logo under one caption (r1908).
    // Its own label stays "The Ohio State University"; the caption carries the
    // full "Techstars Columbus, powered by ..." relationship, so it is read once.
    id: "ohio-state-university",
    name: "The Ohio State University",
    href: "https://www.osu.edu/",
    band: "programs",
    logo: "/partners/ohio-state-university-seal.png",
    invertOnLight: false,
    ariaLabel: "The Ohio State University",
    relationshipLabel: "Program member",
    pairWithId: "techstars",
    caption: "Techstars Columbus, powered by The Ohio State University",
  },
  {
    id: "nvidia-inception",
    name: "NVIDIA Inception",
    href: "https://www.nvidia.com/en-us/startups/",
    band: "programs",
    logo: "/partners/NV_Inception_Program_Logo_NV_Inception_Logo_H_CMYK-1080x662.png.webp",
    relationshipLabel: "Program member",
  },
  {
    id: "bayer",
    name: "Bayer",
    href: "https://www.bayer.com/",
    band: "programs",
    logo: "/partners/Logo_Bayer.png",
    relationshipLabel: "Program member",
  },
  {
    id: "techstars",
    name: "Techstars",
    href: "https://www.techstars.com/",
    band: "programs",
    logo: "/partners/logo-dark.png",
    invertOnLight: true,
    relationshipLabel: "Accelerator alumni",
  },
  {
    id: "masschallenge-switzerland",
    name: "MassChallenge Switzerland",
    href: "https://masschallenge.org/",
    band: "ecosystem",
    logo: "/partners/mc-logo@2x.png",
    relationshipLabel: "Program participant",
  },
  {
    id: "plug-and-play-topeka",
    name: "Plug and Play Topeka",
    href: "https://www.plugandplaytechcenter.com/",
    band: "ecosystem",
    logo: "/partners/pnp-logo.svg",
    relationshipLabel: "Program participant",
  },
];

export const supporters: Supporter[] = allSupporters.filter((s) => !s.hidden);
