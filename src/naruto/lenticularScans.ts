import type { LenticularFrame } from '../viewer/lenticular';

// Frame bounds in the original 320 × 450 collages, keyed by the immutable R2 asset ID.
const twoRows = [[20, 20, 280, 200], [20, 230, 280, 200]] as const;
const scans = new Map<string, readonly LenticularFrame[]>([
  ['7404c643-0a8f-4b81-ba3e-f17cf23d2743', twoRows], // NR-HR-010
  ['b0efcdb9-6c7f-4f2a-98c8-40396dadf969', twoRows], // NR-HR-011
  ['e2ce1de3-2ddc-4bc0-ac94-a5df24050d61', twoRows], // NR-HR-012
  ['50d05c25-11cb-4f1f-8a7d-d7acf28b355f', twoRows], // NR-HR-013
  ['38dbde58-3c27-441a-b82a-e1a7a207a554', twoRows], // NR-HR-014
  ['7775f605-0060-4ac1-8849-089907e4cf65', twoRows], // NR-HR-020
  ['d6107bba-eec2-4e13-927e-2647ed776f49', twoRows], // NR-HR-024
  ['1d7984e2-6e6b-481d-b94c-3837833b1ceb', twoRows], // NR-HR-056
  ['08743375-2fcf-4967-8198-2f250ecdb8cf', twoRows], // NR-HR-057
  ['2006a721-9517-42a2-9433-cb931128e80a', twoRows], // NR-HR-058
  ['bcfd8b03-8d0f-428c-b771-f3a6715a7ea6', twoRows], // NR-HR-081
  ['dbe724dd-d760-4cc8-9431-c0d4dd2139c2', twoRows], // NR-HR-082
  ['2d3aa705-2a46-4cad-b192-f76c4f88e691', twoRows], // NR-HR-083
  ['860dad37-ba5a-479f-be28-740bd289be87', twoRows], // NR-HR-084
  ['62bafa61-26ac-4dfd-8a8d-4f7c24b93dfb', twoRows], // NR-HR-085
  ['31b41ce4-c807-4a12-9387-85d2df7cd148', twoRows], // NR-HR-121
  ['b15423fc-b7d3-4bd8-b7ca-7141d2fd19f3', twoRows], // NR-HR-122
  ['67623762-d332-4a9c-a1c9-bdfac5baeb87', twoRows], // NR-HR-123
  ['910d0fe2-1202-4a92-95cb-4331dfb49409', twoRows], // NR-HR-124
  ['3edeb5a9-8655-4afe-a886-27afa9ede8a8', twoRows], // NR-HR-161
  ['e90d79fb-b5eb-4caa-894d-84fae898853f', twoRows], // NR-HR-162
  ['745f3c27-21c4-4b3f-8bb3-c0882019cb75', twoRows], // NR-HR-163
  ['ad888838-d364-4a26-a965-3bad246d65e4', twoRows], // NR-HR-164
  ['1145ba06-0f24-4912-bc71-5c1158e91336', twoRows], // NR-HR-165
  ['c1b2536d-0da0-43ec-abcd-d7b55f850c79', [[70, 20, 180, 128], [70, 160, 180, 130], [70, 302, 180, 128]]], // HaE-SS-HR-1
  ['dc2c3974-9fbe-47ca-bdb6-bcd5a9471a63', [[20, 123, 134, 96], [166, 123, 134, 96], [20, 229, 134, 98], [166, 229, 134, 98]]], // HaE-SS-HR-2
  ['99b7b1ca-efb7-497c-b0b4-d59faaab63f8', [[70, 20, 181, 129], [70, 161, 181, 128], [70, 301, 181, 129]]], // HaE-SS-HR-3
  ['ee938256-2281-4aae-9508-9a946837a12e', [[20, 123, 134, 98], [166, 123, 134, 98], [20, 230, 134, 96], [166, 230, 134, 96]]], // HaE-SS-HR-4
  ['9ae22c81-4311-4cb5-b663-5df541af6344', [[20, 70, 134, 96], [166, 70, 134, 96], [20, 177, 134, 96], [166, 177, 134, 96], [20, 284, 134, 96], [166, 284, 134, 96]]], // HaE-SS-HR-5
  ['64c46703-3693-4a64-ba1e-d31f8a5dad62', [[70, 20, 180, 128], [70, 161, 180, 128], [70, 301, 180, 128]]], // HaE-SS-HR-6
  ['0486db03-bbe6-4855-97fd-18572d67f6d1', [[70, 20, 180, 128], [70, 161, 180, 128], [70, 301, 180, 128]]], // HaE-SS-HR-7
  ['ea237d08-d11a-496c-b995-3e496ae89079', twoRows], // HaE-SS-HR-8
  ['b42855fc-9e96-4a20-8203-16fd5c74863d', [[19, 19, 282, 202], [19, 229, 282, 202]]], // HaE-SS-HR-9
  ['93311443-18da-4c2a-93a8-ab73b44e0837', [[70, 20, 180, 128], [70, 160, 180, 129], [70, 301, 180, 128]]], // HaE-SS-HR-10
]);

export function lenticularFrames(source: string | null) {
  const asset = source?.match(/\/([a-f0-9-]{36})\.webp(?:\?|$)/i)?.[1];
  return asset ? scans.get(asset) : undefined;
}
