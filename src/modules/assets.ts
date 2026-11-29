import { GamingCanvas } from '../gaming-canvas/main/gaming-canvas.js';
import { AssetManager } from '../gaming-canvas/modules/asset-manager-node/asset-manager.js';
import { AssetManagerManifest, AssetManagerManifestInstance } from '../gaming-canvas/modules/asset-manager-node/models.js';

/**
 * @author tknight-dev
 */

export enum AssetCategory {
	AUDIO_EFFECT = 0,
	AUDIO_MUSIC = 1,
}

export enum AssetCategoryEffect {
	EXPLOSION_01 = 0,
	EXPLOSION_02 = 1,
	EXPLOSION_03 = 2,
	EXPLOSION_04 = 3,
	EXPLOSION_05 = 4,
	EXPLOSION_06 = 5,
	EXPLOSION_07 = 6,
	EXPLOSION_08 = 7,
	EXPLOSION_09 = 8,
	EXPLOSION_10 = 9,
	EXPLOSION_11 = 10,
	EXPLOSION_12 = 11,
	EXPLOSION_13 = 12,
	WATER_SPLASH_01 = 13,
	WATER_SPLASH_02 = 14,
}

export const assetCategoryEffectExplosions: AssetCategoryEffect[] = [
	AssetCategoryEffect.EXPLOSION_01,
	AssetCategoryEffect.EXPLOSION_02,
	AssetCategoryEffect.EXPLOSION_03,
	AssetCategoryEffect.EXPLOSION_04,
	AssetCategoryEffect.EXPLOSION_05,
	AssetCategoryEffect.EXPLOSION_06,
	AssetCategoryEffect.EXPLOSION_07,
	AssetCategoryEffect.EXPLOSION_08,
	AssetCategoryEffect.EXPLOSION_09,
	AssetCategoryEffect.EXPLOSION_10,
	AssetCategoryEffect.EXPLOSION_11,
	AssetCategoryEffect.EXPLOSION_12,
	AssetCategoryEffect.EXPLOSION_13,
];

export interface AssetManagerManifestInstanceAudio extends AssetManagerManifestInstance {
	volume: number;
}

export class ModuleAssets {
	private static manifest: AssetManagerManifest;

	public static async initialize(): Promise<void> {
		// Configure
		ModuleAssets.manifest = {
			assets: new Map(),
		};

		// Populate
		ModuleAssets.manifestAudio();
		ModuleAssets.manifestImage();

		// Done
		AssetManager.setManifest(ModuleAssets.manifest);
	}

	public static async initializeAudio(): Promise<void> {
		const audioData: Map<number, Blob | ImageBitmap | string> | void = await AssetManager.extract({
			categories: new Set([AssetCategory.AUDIO_EFFECT, AssetCategory.AUDIO_MUSIC]),
		});
		if (audioData === undefined) {
			console.error(`ModuleAssets: failed to extract audio`);
		} else {
			await GamingCanvas.audioLoad(<Map<number, string>>audioData);
		}
	}

	public static getManifestInstanceById(assetId: number, category: number): AssetManagerManifestInstance | undefined {
		return AssetManager.getManifestInstanceById(assetId, category);
	}

	public static manifestAudio(): void {
		let assetsAudioEffect: Map<string, AssetManagerManifestInstance> = new Map(),
			assetsAudioMusic: Map<string, AssetManagerManifestInstance> = new Map(),
			manifest: AssetManagerManifest = ModuleAssets.manifest;

		// Configure
		manifest.assets.set(AssetCategory.AUDIO_EFFECT, assetsAudioEffect);
		manifest.assets.set(AssetCategory.AUDIO_MUSIC, assetsAudioMusic);

		// Instances
		assetsAudioEffect.set('audio/effect/explosion_01.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_01,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.5,
		});
		assetsAudioEffect.set('audio/effect/explosion_02.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_02,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.5,
		});
		assetsAudioEffect.set('audio/effect/explosion_03.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_03,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.5,
		});
		assetsAudioEffect.set('audio/effect/explosion_04.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_04,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.75,
		});
		assetsAudioEffect.set('audio/effect/explosion_05.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_05,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.5,
		});
		assetsAudioEffect.set('audio/effect/explosion_06.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_06,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.6,
		});
		assetsAudioEffect.set('audio/effect/explosion_07.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_07,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.5,
		});
		assetsAudioEffect.set('audio/effect/explosion_08.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_08,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 1,
		});
		assetsAudioEffect.set('audio/effect/explosion_09.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_09,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.75,
		});
		assetsAudioEffect.set('audio/effect/explosion_10.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_10,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.5,
		});
		assetsAudioEffect.set('audio/effect/explosion_11.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_11,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 1,
		});
		assetsAudioEffect.set('audio/effect/explosion_12.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_12,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.75,
		});
		assetsAudioEffect.set('audio/effect/explosion_13.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'ironcross32',
			id: AssetCategoryEffect.EXPLOSION_13,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/ironcross32/sounds/756422',
			volume: 0.75,
		});
		assetsAudioEffect.set('audio/effect/water_splash_01.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'roboroo',
			id: AssetCategoryEffect.WATER_SPLASH_01,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/roboroo/sounds/436792',
			volume: 0.1,
		});
		assetsAudioEffect.set('audio/effect/water_splash_02.mp3', <AssetManagerManifestInstanceAudio>{
			author: 'qubodup',
			id: AssetCategoryEffect.WATER_SPLASH_02,
			license: 'Creative Commons 0',
			licenseTimestamp: new Date('2026-11-29T15:07:18.604Z'),
			mimeType: 'audio/mp3',
			url: 'https://freesound.org/people/qubodup/sounds/212143',
			volume: 0.1,
		});
	}

	public static manifestImage(): void {
		let manifest: AssetManagerManifest = ModuleAssets.manifest;
	}
}
