import { GamingCanvasGridUint32Array } from '../gaming-canvas/modules/grid/index.js';
import { WorldSize } from './settings.model.js';
import { WeaponType } from './weapon.model.js';

/**
 * @author tknight-dev
 */

/**
 * Encoding
 *
 * Encoded values only contain the variables required to draw the element graphically
 */
export const worldEncodingBitsHealth: number = 2; // Must match "physics.model.ts", see "physics.model.ts > particleEncodingBitsHealth"
export const worldEncodingBitsType: number = 6; // Must match "physics.model.ts", see "physics.model.ts > particleEncodingBitsTypeValue"

export const worldEncodingShiftHealth: number = worldEncodingBitsType; // 2nd from right
// export const worldEncodingShiftType: number = 0; // 1st from right, always

export const worldEncodingValueHealth: number = Math.pow(2, worldEncodingBitsHealth) - 1;
export const worldEncodingValueSolidType: number = Math.pow(2, worldEncodingBitsType) - 1;

export const worldEncodingMaskHealth: number = worldEncodingValueHealth << worldEncodingShiftHealth;
export const worldEncodingMaskSolidType: number = worldEncodingValueSolidType;

/**
 * Solid
 */
export interface Solid {}

// Limited to 64 types (0x3ff, binary(0011 1111), 6bits)
export const SolidTypeMaskMux: number = 0x30; // binary(0011 0000)
export const SolidTypeMaskValue: number = 0x0f; // binary(0000 1111), upto 15 values
export const SolidTypeMuxSpecial: number = 0x10; // binary(0001 0000)
export const SolidTypeMuxWeapon: number = 0x20; // binary(0010 0000)
export enum SolidType {
	DIRT = 0x0,
	LAVA = 0x1,
	ROCK = 0x2,
	WATER = 0x3,
	// SPECIAL_LIGHT = 0x0 | SolidTypeMuxSpecial,
	WEAPON_LANDMINE = 0x0 | SolidTypeMuxWeapon,
}
export const SolidTypeWeaponMap: { [key in SolidType]: WeaponType | undefined } = {
	[SolidType.DIRT]: undefined,
	[SolidType.LAVA]: undefined,
	[SolidType.ROCK]: undefined,
	[SolidType.WATER]: undefined,
	[SolidType.WEAPON_LANDMINE]: WeaponType.STANDARD,
};

/**
 * World
 */
export interface World {
	bedrock: boolean; // The bottom of the map should stack solids (true) or just delete them (false)
	grid: GamingCanvasGridUint32Array;
	windX: number;
	windY: number;
}
