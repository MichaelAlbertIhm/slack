import type {RoomId} from './map.ts';

// Hues follow the pixel workroom; values are lifted so the toon characters separate from the floor.
export const color={
  space:0x070d1c,hull:0x2b3a55,hullDark:0x1a2540,hullLight:0x5a7196,trim:0x8fa6c4,
  floor:0x465a78,floorAlt:0x4e6484,corridor:0x5b7394,groove:0x33435f,
  wall:0xc9d3dc,wallShade:0x9fb0c0,cream:0xf1e4c6,white:0xf4f6f8,
  dark:0x22293c,steel:0x74859c,steelDark:0x3f4d66,wood:0xc98f55,woodDark:0x8f5f3a,
  orange:0xe8743f,amber:0xf2b04a,coral:0xe06a55,coralDark:0xa84a40,lilac:0xa493d6,violet:0x6a5aa8,
  teal:0x3fb8a8,leaf:0x62b35a,leafLight:0x9bd86a,leafDark:0x3a7d4b,soil:0x5a4030,
  cyan:0x7ff0e6,warm:0xffd49a,red:0xff6a5c
} as const;

export type RoomTheme={accent:number;floor:number;floorAlt:number;light:number;glow:number};
export const roomTheme:Record<RoomId,RoomTheme>={
  development:{accent:0x2fa7a0,floor:0x3d6474,floorAlt:0x446e7e,light:0x9ff5ea,glow:0x54e0d2},
  research:{accent:0x7a68cf,floor:0x4d4c7c,floorAlt:0x565589,light:0xc9baff,glow:0xa88dff},
  review:{accent:0xe2a53c,floor:0x6d6153,floorAlt:0x776a5a,light:0xffe0a6,glow:0xffc45e},
  meeting:{accent:0x46c2ae,floor:0x40606c,floorAlt:0x476a77,light:0xb4f3e6,glow:0x67ead2},
  lounge:{accent:0xd9614f,floor:0x9a6f4d,floorAlt:0xa67a56,light:0xffc79a,glow:0xffa468},
  operations:{accent:0x59a86c,floor:0x4a6258,floorAlt:0x526c61,light:0xc4f2c0,glow:0x8ce58f}
};
