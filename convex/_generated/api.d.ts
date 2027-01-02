/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as ai from "../ai.js";
import type * as aiBudget from "../aiBudget.js";
import type * as aiChoice from "../aiChoice.js";
import type * as aiOff from "../aiOff.js";
import type * as analyze from "../analyze.js";
import type * as analyzeOutfit from "../analyzeOutfit.js";
import type * as auth from "../auth.js";
import type * as backup from "../backup.js";
import type * as claudeFailure from "../claudeFailure.js";
import type * as clip from "../clip.js";
import type * as closet from "../closet.js";
import type * as collections from "../collections.js";
import type * as crons from "../crons.js";
import type * as cutOuts from "../cutOuts.js";
import type * as daysKept from "../daysKept.js";
import type * as deleted from "../deleted.js";
import type * as demoNumbers from "../demoNumbers.js";
import type * as device from "../device.js";
import type * as enhance from "../enhance.js";
import type * as enhancements from "../enhancements.js";
import type * as examples from "../examples.js";
import type * as feed from "../feed.js";
import type * as files from "../files.js";
import type * as fitMath from "../fitMath.js";
import type * as follows from "../follows.js";
import type * as frontPhoto from "../frontPhoto.js";
import type * as items from "../items.js";
import type * as look from "../look.js";
import type * as lookImages from "../lookImages.js";
import type * as migrations from "../migrations.js";
import type * as notices from "../notices.js";
import type * as outfitModel from "../outfitModel.js";
import type * as outfitTags from "../outfitTags.js";
import type * as outfits from "../outfits.js";
import type * as period from "../period.js";
import type * as pickOutfit from "../pickOutfit.js";
import type * as pieceShare from "../pieceShare.js";
import type * as pieceTags from "../pieceTags.js";
import type * as posts from "../posts.js";
import type * as profileRules from "../profileRules.js";
import type * as profiles from "../profiles.js";
import type * as rateWardrobe from "../rateWardrobe.js";
import type * as reports from "../reports.js";
import type * as reportsSettle from "../reportsSettle.js";
import type * as sample from "../sample.js";
import type * as scentWhen from "../scentWhen.js";
import type * as signInServices from "../signInServices.js";
import type * as sizing from "../sizing.js";
import type * as sizingRead from "../sizingRead.js";
import type * as stats from "../stats.js";
import type * as stylist from "../stylist.js";
import type * as tone from "../tone.js";
import type * as utilization from "../utilization.js";
import type * as wardrobeReview from "../wardrobeReview.js";
import type * as wardrobeSummary from "../wardrobeSummary.js";
import type * as wears from "../wears.js";
import type * as wordFilter from "../wordFilter.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  ai: typeof ai;
  aiBudget: typeof aiBudget;
  aiChoice: typeof aiChoice;
  aiOff: typeof aiOff;
  analyze: typeof analyze;
  analyzeOutfit: typeof analyzeOutfit;
  auth: typeof auth;
  backup: typeof backup;
  claudeFailure: typeof claudeFailure;
  clip: typeof clip;
  closet: typeof closet;
  collections: typeof collections;
  crons: typeof crons;
  cutOuts: typeof cutOuts;
  daysKept: typeof daysKept;
  deleted: typeof deleted;
  demoNumbers: typeof demoNumbers;
  device: typeof device;
  enhance: typeof enhance;
  enhancements: typeof enhancements;
  examples: typeof examples;
  feed: typeof feed;
  files: typeof files;
  fitMath: typeof fitMath;
  follows: typeof follows;
  frontPhoto: typeof frontPhoto;
  items: typeof items;
  look: typeof look;
  lookImages: typeof lookImages;
  migrations: typeof migrations;
  notices: typeof notices;
  outfitModel: typeof outfitModel;
  outfitTags: typeof outfitTags;
  outfits: typeof outfits;
  period: typeof period;
  pickOutfit: typeof pickOutfit;
  pieceShare: typeof pieceShare;
  pieceTags: typeof pieceTags;
  posts: typeof posts;
  profileRules: typeof profileRules;
  profiles: typeof profiles;
  rateWardrobe: typeof rateWardrobe;
  reports: typeof reports;
  reportsSettle: typeof reportsSettle;
  sample: typeof sample;
  scentWhen: typeof scentWhen;
  signInServices: typeof signInServices;
  sizing: typeof sizing;
  sizingRead: typeof sizingRead;
  stats: typeof stats;
  stylist: typeof stylist;
  tone: typeof tone;
  utilization: typeof utilization;
  wardrobeReview: typeof wardrobeReview;
  wardrobeSummary: typeof wardrobeSummary;
  wears: typeof wears;
  wordFilter: typeof wordFilter;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
  authApple: import("@convex-dev/auth/components/apple/_generated/component.js").ComponentApi<"authApple">;
};
