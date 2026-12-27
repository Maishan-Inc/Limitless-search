export const PROJECT_REPOSITORY = "https://github.com/Maishan-Inc/Limitless-search";
export const PROJECT_ISSUES = `${PROJECT_REPOSITORY}/issues`;
export const PROJECT_NEW_ISSUE = `${PROJECT_ISSUES}/new`;
export const COMMUNITY_URL = "https://freeanime.org";

/** Public navigation shared with freeanime.org. */
export const COMMUNITY_LINKS = {
  categories: [
    `${COMMUNITY_URL}/video?group_id=53c2f460-50b1-4de1-900c-2b39c5245f1f`,
    `${COMMUNITY_URL}/video?group_id=dc8a4b0d-55e8-47ac-acce-0b3983ab0550`,
    `${COMMUNITY_URL}/video?group_id=b14cb669-9d61-4499-9cda-2a680bb34195`,
  ],
  search: "https://search.freeanime.org",
  invitation: `${COMMUNITY_URL}/invitation/apply`,
  terms: `${COMMUNITY_URL}/terms`,
  privacy: `${COMMUNITY_URL}/privacy`,
  about: `${COMMUNITY_URL}/about`,
  status: `${COMMUNITY_URL}/system/status`,
  cms: `${COMMUNITY_URL}/mxanimecms`,
  star: "https://github.com/Maishan-Inc/MXAnime-CMS",
} as const;
