import {
	GamingCanvasConstPI_1_000,
	GamingCanvasConstPI_2_000,
	GamingCanvasDoubleLinkedList,
	GamingCanvasDoubleLinkedListNode,
	GamingCanvasStat,
} from '../../gaming-canvas/main/index.js';
import { GamingCanvasGridUint32Array } from '../../gaming-canvas/modules/grid/grid.js';
import {
	SolidType,
	SolidTypeMaskValue,
	SolidTypeMuxWeapon,
	SolidTypeWeaponMap,
	World,
	worldEncodingMaskHealth,
	worldEncodingMaskSolidType,
	worldEncodingShiftHealth,
	worldEncodingValueHealth,
} from '../../models/world.model.js';
import {
	Particle,
	particleEncodingShiftHealth,
	particleEncodingShiftType,
	particleEncodingShiftTypeValue,
	particleEncodingShiftX,
	ParticleInitial,
	ParticleType,
} from '../../models/physics.model.js';
import { WindStrength, WorldSize } from '../../models/settings.model.js';
import { Weapon, WeaponType, weaponTypeProperties, WeaponTypeProperty } from '../../models/weapon.model.js';
import {
	WorkerMainCalcBusInputCmd,
	WorkerMainCalcBusInputDataInit,
	WorkerMainCalcBusInputDataWorld,
	WorkerMainCalcBusInputDataSettings,
	WorkerMainCalcBusInputPayload,
	WorkerMainCalcBusOutputCmd,
	WorkerMainCalcBusOutputPayload,
	WorkerMainCalcBusStats,
	WorkerMainCalcBusOutputAudio,
	WorkerMainCalcBusInputDataAudio,
	WorkerMainCalcBusOutputExplosion,
} from './main-calc.model.js';
import { Tank } from '../../models/tank.model.js';
import { AssetCategory, AssetCategoryEffect, assetCategoryEffectExplosions, AssetManagerManifestInstanceAudio, ModuleAssets } from '../../modules/assets.js';

/**
 * @author tknight-dev
 */

/*
 * Input: from Main Thread
 */
self.onmessage = (event: MessageEvent) => {
	const payload: WorkerMainCalcBusInputPayload = event.data;

	switch (payload.cmd) {
		case WorkerMainCalcBusInputCmd.AUDIO_START:
			WorkerMainCalcEngine.inputAudio(true, <WorkerMainCalcBusInputDataAudio>payload.data);
			break;
		case WorkerMainCalcBusInputCmd.AUDIO_STOP:
			WorkerMainCalcEngine.inputAudio(false, <WorkerMainCalcBusInputDataAudio>payload.data);
			break;
		case WorkerMainCalcBusInputCmd.INIT:
			WorkerMainCalcEngine.initialize(<WorkerMainCalcBusInputDataInit>payload.data);
			break;
		case WorkerMainCalcBusInputCmd.MAP:
			WorkerMainCalcEngine.inputWorld(<WorkerMainCalcBusInputDataWorld>payload.data);
			break;
		case WorkerMainCalcBusInputCmd.PARTICLE:
			WorkerMainCalcEngine.inputParticle(<ParticleInitial<Weapon> | ParticleInitial<Weapon>[]>payload.data);
			break;
		case WorkerMainCalcBusInputCmd.SETTINGS:
			WorkerMainCalcEngine.inputSettings(<WorkerMainCalcBusInputDataSettings>payload.data);
			break;
	}
};

interface AudioInstance {
	assetId: AssetCategoryEffect;
	instance: number;
	x: number;
	y: number;
}

class WorkerMainCalcEngine {
	private static audio: Map<number, AudioInstance> = new Map();
	private static animationFrameRequest: number;
	private static particles: GamingCanvasDoubleLinkedList<Particle<any>> = new GamingCanvasDoubleLinkedList();
	private static particlePool: GamingCanvasDoubleLinkedList<Particle<any>> = new GamingCanvasDoubleLinkedList();
	private static settings: WorkerMainCalcBusInputDataSettings;
	private static settingsNew: boolean;
	private static stats: { [key: number]: GamingCanvasStat } = {};
	private static tanks: Map<number, Tank> = new Map();
	private static world: World;
	private static worldNew: boolean;

	public static async initialize(data: WorkerMainCalcBusInputDataInit): Promise<void> {
		// Assets
		await ModuleAssets.initialize();

		// Stats
		WorkerMainCalcEngine.stats[WorkerMainCalcBusStats.ALL] = new GamingCanvasStat(50);
		WorkerMainCalcEngine.stats[WorkerMainCalcBusStats.AUDIO] = new GamingCanvasStat(50);

		// Config: World
		WorkerMainCalcEngine.inputWorld(data as WorkerMainCalcBusInputDataWorld);

		// Config: Settings
		WorkerMainCalcEngine.inputSettings(data as WorkerMainCalcBusInputDataSettings);

		// Pool: Particles
		let particlePool: GamingCanvasDoubleLinkedList<Particle<any>> = WorkerMainCalcEngine.particlePool,
			particlePoolSize: number = WorkerMainCalcEngine.settings.particlePoolSize;
		for (let i = 0; i < particlePoolSize; i++) {
			particlePool.pushEnd({
				arctan: 0,
				arctanOriginal: 0,
				gridIndex: 0,
				health: 0,
				id: 0,
				node: <any>undefined,
				payload: undefined,
				posX: 0,
				posXOriginal: 0,
				posY: 0,
				posYOriginal: 0,
				type: 0,
				typeValue: 0,
				velX: 0,
				velXScaled: 0,
				velY: 0,
				velYScaled: 0,
			});
		}

		// Done
		WorkerMainCalcEngine.animationLoop();
		WorkerMainCalcEngine.post([
			{
				cmd: WorkerMainCalcBusOutputCmd.INIT_COMPLETE,
				data: true,
			},
		]);
	}

	/*
	 * Input
	 */

	public static inputAudio(start: boolean, data: WorkerMainCalcBusInputDataAudio): void {
		if (data.instance !== null && data.request !== undefined) {
			if (start === true) {
				const audioInstance: AudioInstance = <AudioInstance>WorkerMainCalcEngine.audio.get(data.request);

				if (audioInstance !== undefined) {
					audioInstance.instance = data.instance;
				}
			} else {
				WorkerMainCalcEngine.audio.delete(data.request);
			}
		}
	}

	public static inputParticle(data: ParticleInitial<Weapon> | ParticleInitial<Weapon>[]): void {
		let datam: ParticleInitial<Weapon>, particle: Particle<Weapon>, tank: Tank | undefined;

		// TMP: eventually this will just be a map of actual tanks to use instead
		if (tank === undefined) {
			tank = {
				armor: 10,
				health: 90,
				id: 0,
				inventory: {},
				money: 10,
				name: 'TankyMcTankFace',
				statHorsepower: 10,
				statPower: 10,
			};
			WorkerMainCalcEngine.tanks.set(tank.id, tank);
		}

		if (Array.isArray(data) !== true) {
			data = [data];
		}

		for (datam of data) {
			particle = <Particle<Weapon>>datam;

			particle.arctanOriginal = particle.arctan;
			particle.posXOriginal = particle.posX;
			particle.posYOriginal = particle.posY;
			particle.velX = particle.payload.powerPercentage * tank.statPower * Math.cos(particle.arctan);
			particle.velY = particle.payload.powerPercentage * tank.statPower * Math.sin(particle.arctan);

			// Fix rounding errors
			if (Math.abs(particle.velX) < 0.00001) {
				particle.velX = 0;
			}
			if (Math.abs(particle.velY) < 0.00001) {
				particle.velY = 0;
			}

			WorkerMainCalcEngine.particles.pushEnd(particle);
		}
	}

	public static inputSettings(data: WorkerMainCalcBusInputDataSettings): void {
		WorkerMainCalcEngine.settings = data;
		WorkerMainCalcEngine.settingsNew = true;
	}

	public static inputWorld(data: WorkerMainCalcBusInputDataWorld): void {
		WorkerMainCalcEngine.world = data.world;
		WorkerMainCalcEngine.world.grid = GamingCanvasGridUint32Array.from(data.world.grid.data);
		WorkerMainCalcEngine.worldNew = true;
	}

	/*
	 * Output: to Main Thread
	 */
	private static post(payloads: WorkerMainCalcBusOutputPayload[], data?: Transferable[]): void {
		self.postMessage(payloads, (data || []) as any);
	}

	/*
	 * Main Loop
	 */
	private static animationLoop(): void {
		let arcTan: number,
			audio: Map<number, AudioInstance> = WorkerMainCalcEngine.audio,
			audioInstance: AudioInstance,
			audioPostStack: WorkerMainCalcBusOutputAudio[],
			audioRequestCounter: number = 0,
			buffers: ArrayBufferLike[] = [],
			distance: number,
			explosions: WorkerMainCalcBusOutputExplosion[] = [],
			collisionX: boolean,
			collisionY: boolean,
			collisionNextGridIndex: number,
			collisionNextParticle: Particle<any> | undefined,
			collisionNextResultLiquidSwap: boolean,
			collisionNextResultHardStop: boolean,
			collisionNextType: number,
			collisionWeapon: WorkerMainCalcBusOutputExplosion | undefined,
			collisionWeapons: GamingCanvasDoubleLinkedList<WorkerMainCalcBusOutputExplosion> = new GamingCanvasDoubleLinkedList(),
			cpuCycleTimeInMs: number = 10,
			force: number,
			forceVelMax: number = 0.5,
			forceX: number,
			forceY: number,
			grid: GamingCanvasGridUint32Array,
			gridClone: GamingCanvasGridUint32Array | undefined,
			gridData: Uint32Array, // AKA inactive solids
			gridIndex: number,
			gridIndexEff: number,
			gridSideLength: number,
			gridUpdate: boolean,
			gridYLimit: number,
			heightMapGrid: number[],
			heightMapParticles: number[],
			i: number,
			mathAtan2: any = Math.atan2,
			mathCos: any = Math.cos,
			mathSin: any = Math.sin,
			particle: Particle<any>,
			particleAdd: boolean,
			particleId: number = 0,
			particleLiquid: Particle<any> | undefined,
			particleMap: Map<number, Particle<any>> = new Map(), // <gridPostion, particle>
			particleMapUpdate: boolean,
			particleNode: GamingCanvasDoubleLinkedListNode<Particle<any>> | undefined,
			particleNodeNext: GamingCanvasDoubleLinkedListNode<Particle<any>> | undefined,
			particlePool: GamingCanvasDoubleLinkedList<Particle<any>> = WorkerMainCalcEngine.particlePool,
			particlePoolInstance: Particle<any> | undefined,
			particlePoolInstanceNode: GamingCanvasDoubleLinkedListNode<Particle<any>> | undefined,
			particles: GamingCanvasDoubleLinkedList<Particle<any>> = new GamingCanvasDoubleLinkedList(),
			particlesEncoded: Uint32Array | undefined,
			particlesEncodedLast: boolean,
			physicsGravity: number = 0.0005,
			physicsGravityLiquid: boolean,
			physicsGravityLimit: number = -1,
			physicsLiquidAvailable: boolean,
			physicsLiquidDirection: number,
			physicsLiquidDirectionMomentum: number = 0.0105,
			physicsLiquidDirectionMomentumMax: number = 0.01,
			physicsLiquidDirections: number[] = [1, -1],
			physicsLiquidMoved: boolean,
			physicsLiquidOverAirCount: number,
			physicsResistanceFriction: number = 0.95, // The closer to 1 the less this has effect
			physicsResistanceLiquidLimitY: number = 0.2,
			physicsResistanceLiquidSurfaceTensionX: number = 0.95, // The closer to 0 the less horizontal motion per swap
			physicsResistanceLiquidSurfaceTensionY: number = 0.05, // The closer to 1 the less this has effect
			physicsResistanceSecondary: number = 0.5, // Collision X will reduce velocity Y by this amount
			physicsSplashes: number[] = [],
			physicsSplashesEncoded: Uint32Array | undefined,
			physicsSplashesVelocityMin: number = 0.55,
			physicsSplashAudioTimestamp: number = performance.now(),
			physicsSplashAudioLimitInMs: number = 60,
			physicsVelocityMin: number = 0.01,
			posXInteger: number,
			posXIntegerNext: number,
			posYInteger: number,
			posYIntegerNext: number,
			randomNumberLength: number = 100,
			randomNumber: number,
			randomNumbers: number[] = [...Array(randomNumberLength)].map((e) => Math.random()),
			randomNumbersIndex: number = 0,
			timestampAudio: number = performance.now(),
			timestampCPU: number = performance.now(),
			timestampCPUDelta: number,
			timestampFPSDelta: number,
			timestampFPSThen: number = performance.now(),
			timestampStats: number = performance.now(),
			settingsEdgesWrap: boolean,
			settingsFPMS: number = 16.666,
			settingsParticlePoolSize: number,
			settingsWindRandomize: boolean,
			settingsWindStrength: WindStrength,
			statAll: GamingCanvasStat = WorkerMainCalcEngine.stats[WorkerMainCalcBusStats.ALL],
			statAudio: GamingCanvasStat = WorkerMainCalcEngine.stats[WorkerMainCalcBusStats.AUDIO],
			statAllRaw: Float32Array,
			statAudioRaw: Float32Array,
			velMaxAbs: number,
			volumeModifier: number,
			weaponAudioCount: number,
			weaponDetonationAtomizeRadius: number,
			weaponDetonationExplosiveRadius: number,
			weaponDetonationEnergize: boolean,
			weaponDamageArmor: number,
			weaponDamageExplosive: number,
			weaponDamageStandard: number,
			weaponType: WeaponType,
			weaponTypeProperty: WeaponTypeProperty,
			world: World,
			worldBedrock: boolean,
			x: number,
			xNextIndex: number,
			xCalc: number,
			xNext: number,
			xVel: number,
			y: number,
			yCalc: number,
			yNext: number,
			yVel: number;

		/**
		 * @param gridIndex allows for 3d audio with live updates
		 */
		const audioPlay = (assetCategory: AssetCategory, assetId: AssetCategoryEffect, volumeModifier: number = 1, gridIndex?: number): number | null => {
			let audioProperties: AssetManagerManifestInstanceAudio = <AssetManagerManifestInstanceAudio>(
				ModuleAssets.getManifestInstanceById(assetCategory, assetId)
			);

			if (gridIndex !== undefined) {
				// Cache
				const audioY = gridIndex % gridSideLength,
					audioInstance: AudioInstance = {
						assetId: assetId,
						instance: 0,
						x: (gridIndex - audioY) / gridSideLength + 0.5, // 0.5 center
						y: audioY + 0.5, // 0.5 center
					},
					request: number = audioRequestCounter++;

				// Cache
				audio.set(request, audioInstance);

				// Post to audio engine thread
				WorkerMainCalcEngine.post([
					{
						cmd: WorkerMainCalcBusOutputCmd.AUDIO,
						data: {
							assetId: assetId,
							pan: Math.max(-1, Math.min(1, (2 * audioInstance.x) / gridSideLength - 1)),
							volume: audioProperties.volume,
							request: request,
						},
					},
				]);

				return request;
			} else {
				WorkerMainCalcEngine.post([
					{
						cmd: WorkerMainCalcBusOutputCmd.AUDIO,
						data: {
							assetId: assetId,
							pan: 0,
							volume: audioProperties.volume,
						},
					},
				]);

				return null;
			}
		};

		const particleFromPool = (
			gridIndex: number = 0,
			health: number = worldEncodingValueHealth,
			particleType: ParticleType = ParticleType.SOLID,
			particleTypeValue: number = 0,
			posX: number = 0,
			posY: number = 0,
		): Particle<any> => {
			particlePoolInstanceNode = particlePool.popStartNode();
			if (particlePoolInstanceNode === undefined) {
				particlePoolInstanceNode = {
					data: {
						arctan: 0,
						arctanOriginal: 0,
						gridIndex: gridIndex,
						health: health,
						id: particleId++,
						node: <any>undefined,
						payload: undefined,
						posX: posX,
						posXOriginal: posX,
						posY: posY,
						posYOriginal: posY,
						type: particleType,
						typeValue: particleTypeValue,
						velX: 0,
						velXScaled: 0,
						velY: 0,
						velYScaled: 0,
					},
				};
				particlePoolInstance = particlePoolInstanceNode.data;
			} else {
				particlePoolInstance = particlePoolInstanceNode.data;
				particlePoolInstance.arctan = 0;
				particlePoolInstance.arctanOriginal = 0;
				particlePoolInstance.gridIndex = gridIndex;
				particlePoolInstance.health = health;
				particlePoolInstance.id = particleId++;
				particlePoolInstance.payload = undefined;
				particlePoolInstance.posX = posX;
				particlePoolInstance.posXOriginal = posX;
				particlePoolInstance.posY = posY;
				particlePoolInstance.posYOriginal = posY;
				particlePoolInstance.type = particleType;
				particlePoolInstance.typeValue = particleTypeValue;
				particlePoolInstance.velX = 0;
				particlePoolInstance.velXScaled = 0;
				particlePoolInstance.velY = 0;
				particlePoolInstance.velYScaled = 0;
			}

			// Done
			particleMap.set(gridIndex, particlePoolInstance);
			particlePoolInstance.node = particles.pushEndNode(particlePoolInstanceNode);

			return particlePoolInstance;
		};

		const go = (timestampNow: number) => {
			// Always start the request for the next frame first!
			WorkerMainCalcEngine.animationFrameRequest = requestAnimationFrame(go);

			// Config
			if (WorkerMainCalcEngine.settingsNew === true) {
				WorkerMainCalcEngine.settingsNew = false;

				settingsEdgesWrap = WorkerMainCalcEngine.settings.edgesWrap;
				settingsFPMS = Math.round((1000 / WorkerMainCalcEngine.settings.fps) * 1000) / 1000;
				settingsParticlePoolSize = WorkerMainCalcEngine.settings.particlePoolSize;
				settingsWindRandomize = WorkerMainCalcEngine.settings.windRandomize;
				settingsWindStrength = WorkerMainCalcEngine.settings.windStrength;

				// Cycle the physics system 25% faster than the desired FPS rate
				cpuCycleTimeInMs = (settingsFPMS * 0.75) | 0;
			}

			if (WorkerMainCalcEngine.worldNew === true) {
				WorkerMainCalcEngine.worldNew = false;

				world = WorkerMainCalcEngine.world;
				worldBedrock = world.bedrock;

				// Grid
				grid = world.grid;
				gridData = grid.data;
				gridSideLength = grid.sideLength;
				gridUpdate = true;
				gridYLimit = (gridSideLength * 9) / 16;

				// Return all particles to the pool
				particleNode = particles.start;
				while (particleNode !== undefined) {
					particlePool.pushEnd(particleNode.data);
					particleNode = particleNode.next;
				}
				particles.clear();
				particleId = 0;

				// Convert all liquids on the map to particles
				for (x = 0; x < gridSideLength; x++) {
					for (y = 0; y < gridSideLength; y++) {
						gridIndex = x * gridSideLength + y;
						collisionNextType = gridData[gridIndex] & worldEncodingMaskSolidType;

						if (collisionNextType === SolidType.LAVA || collisionNextType === SolidType.WATER) {
							if (y < gridYLimit === true) {
								particlePoolInstance = particleFromPool(
									gridIndex,
									(gridData[gridIndex] & worldEncodingMaskHealth) >> worldEncodingShiftHealth,
									ParticleType.SOLID,
									collisionNextType,
									x,
									y,
								);
							}

							gridData[gridIndex] = 0;
						}
					}
				}
			}

			if (WorkerMainCalcEngine.particles.length !== 0) {
				particleNode = WorkerMainCalcEngine.particles.start;
				while (particleNode !== undefined) {
					particleNodeNext = particleNode.next;
					gridIndex = (particleNode.data.posX | 0) * gridSideLength + (particleNode.data.posY | 0);

					// Get particle that occupies the same space
					collisionNextParticle = particleMap.get(gridIndex);

					// Validate
					if (particleNode.data.type === ParticleType.WEAPON) {
						if (collisionNextParticle === undefined || collisionNextParticle.type !== ParticleType.WEAPON) {
							gridData[gridIndex] = 0;
							particleAdd = true;

							if (collisionNextParticle !== undefined) {
								// remove it
								particleMap.delete(collisionNextParticle.gridIndex);
								particles.remove(collisionNextParticle.node);
								if (particlePool.length < settingsParticlePoolSize) {
									// Recover the particle if the pool is low
									particlePool.pushEndNode(collisionNextParticle.node);
								}
							}
						}
					} else if (gridData[gridIndex] === 0 && collisionNextParticle === undefined) {
						particleAdd = true;
					}

					// Add
					if (particleAdd === true) {
						particleAdd = false;
						particleMap.set(gridIndex, particleNode.data);
						particleNode.data.node = particles.pushEndNode(particleNode);

						particleNode.data.gridIndex = gridIndex;
						particleNode.data.id = particleId++;
					}

					// Done
					particleNode = particleNodeNext;
				}
				WorkerMainCalcEngine.particles.clear();
			}

			// Animate
			if (particleMap.size === 0) {
				timestampCPU = timestampNow;
			}
			timestampCPUDelta = timestampNow - timestampCPU;
			if (timestampCPUDelta >= cpuCycleTimeInMs) {
				timestampCPU = timestampNow;

				// Start
				statAll.watchStart();

				// Calc: Pre-motion Physics
				particleNode = particles.start;
				while (particleNode !== undefined) {
					particle = particleNode.data;
					particleNodeNext = particleNode.next;
					gridIndex = (particle.posX | 0) * gridSideLength + (particle.posY | 0);

					// Friction: Limit the effect of gravity to simulate terminal velocity
					xVel = particle.velX < 0 ? -particle.velX : particle.velX;
					if (gridData[gridIndex + 1] !== 0 && xVel > physicsVelocityMin) {
						particle.velX *= physicsResistanceFriction;
					}

					// Gravity: Limit the effect of gravity to simulate terminal velocity
					if ((particle.posY | 0) !== gridYLimit && particle.velY > physicsGravityLimit) {
						physicsGravityLiquid = false;
						if (particle.type === ParticleType.SOLID && particle.typeValue !== SolidType.WATER && particle.typeValue !== SolidType.LAVA) {
							collisionNextParticle = particleMap.get(gridIndex + 1);

							if (
								collisionNextParticle !== undefined &&
								collisionNextParticle.type === ParticleType.SOLID &&
								(collisionNextParticle.typeValue === SolidType.WATER || collisionNextParticle.typeValue === SolidType.LAVA)
							) {
								physicsGravityLiquid = true;
							}
						}

						if (physicsGravityLiquid === true) {
							// Falling through LIQUID
							yVel = particle.velY < 0 ? -particle.velY : particle.velY;
							if (yVel < physicsResistanceLiquidLimitY) {
								particle.velY -= (timestampCPUDelta * physicsGravity) / 2;
								// vconsole.log('  >> LIQUID');
							}
						} else {
							// Falling through AIR
							particle.velY -= timestampCPUDelta * physicsGravity;
							// console.log('  >> AIR', particle.velY);
						}
					}

					// Done
					particleNode = particleNodeNext;
				}

				// Calc: Motion
				velMaxAbs = 0;

				// Calc: velMaxAbs
				particleNode = particles.start;
				while (particleNode !== undefined) {
					particle = particleNode.data;
					particleNodeNext = particleNode.next;

					xVel = particle.velX < 0 ? -particle.velX : particle.velX;
					if (xVel > velMaxAbs === true) {
						velMaxAbs = xVel;
					}

					yVel = particle.velY < 0 ? -particle.velY : particle.velY;
					if (yVel > velMaxAbs === true) {
						velMaxAbs = yVel;
					}

					// Done
					particleNode = particleNodeNext;
				}

				/**
				 * Calc: Velocity Scale
				 *
				 * All velocities are scaled such that the fastest velocity is equal to 1. Each cycle then moves particles a maximum of one pixel at a time
				 */
				particleNode = particles.start;
				while (particleNode !== undefined) {
					particle = particleNode.data;
					particleNodeNext = particleNode.next;

					if (velMaxAbs === 0) {
						particle.velXScaled = 0;
						particle.velYScaled = 0;
					} else if (velMaxAbs < 1) {
						particle.velXScaled = particle.velX;
						particle.velYScaled = particle.velY;
					} else {
						// X
						if (particle.velX === 0) {
							particle.velXScaled = 0;
						} else {
							particle.velXScaled = particle.velX / velMaxAbs;
						}

						// Y
						if (particle.velY === 0) {
							particle.velYScaled = 0;
						} else {
							particle.velYScaled = particle.velY / velMaxAbs;
						}
					}

					// Done
					particleNode = particleNodeNext;
				}

				// Calc: Physics
				particleNode = particles.start;
				while (particleNode !== undefined) {
					collisionNextParticle = undefined;
					collisionX = false;
					collisionY = false;
					particle = particleNode.data;
					particleNodeNext = particleNode.next;
					particleMapUpdate = true;

					// Position: Current
					posXInteger = particle.posX | 0;
					posYInteger = particle.posY | 0;

					// Calc: Motion
					particle.posX += particle.velXScaled * velMaxAbs;
					particle.posY -= particle.velYScaled * velMaxAbs;

					// Position: Next
					posXIntegerNext = particle.posX | 0;
					posYIntegerNext = particle.posY | 0;
					particleMap.delete(particle.gridIndex);
					particle.gridIndex = posXIntegerNext * gridSideLength + posYIntegerNext;

					// Calc: New Position
					if (posXInteger !== posXIntegerNext || posYInteger !== posYIntegerNext) {
						// Position: X wrap check
						if (posXIntegerNext < 0 || posXIntegerNext >= gridSideLength) {
							if (settingsEdgesWrap === true) {
								posXIntegerNext = (posXIntegerNext + gridSideLength) % gridSideLength;
								particle.posX = posXIntegerNext;
							} else {
								if (posXIntegerNext < 0) {
									posXIntegerNext = 0;
									particle.posX = 0;
								} else {
									posXIntegerNext = gridSideLength;
									particle.posX = gridSideLength;
								}

								collisionX = true;
								particle.velX = 0;
							}

							particle.gridIndex = posXIntegerNext * gridSideLength + posYIntegerNext;
						}

						// Position: Y max check
						if (posYIntegerNext >= gridYLimit) {
							if (worldBedrock === true) {
								collisionNextGridIndex = posXIntegerNext * gridSideLength + posYIntegerNext;
								collisionNextType = SolidType.ROCK;
								collisionY = true;
								posYIntegerNext = gridYLimit - 1;
								particle.posY = posYIntegerNext;
								particle.velY = 0;

								particle.gridIndex = posXIntegerNext * gridSideLength + posYIntegerNext;
							} else {
								if (particle.type === ParticleType.TANK) {
									// TODO: TANK DIED lol
								}

								// Remove particle
								particles.remove(particle.node);
								if (particlePool.length < settingsParticlePoolSize) {
									// Recover the particle if the pool is low
									particlePool.pushEndNode(particle.node);
								}

								// Done
								particleNode = particleNodeNext;
								continue; // skip the collision logic, the particle doesn't exist anymore
							}
						}

						// Calc: Collisions
						if (particle.type === ParticleType.TANK) {
							// Tank width != 1px
						} else {
							// Calc: Collision - X
							if (particle.velX !== 0 && posYInteger > -1 && collisionX !== true && posXInteger !== posXIntegerNext) {
								gridIndex = posXIntegerNext * gridSideLength + posYInteger;
								collisionNextParticle = particleMap.get(gridIndex);

								if (gridData[gridIndex] !== 0 || (collisionNextParticle !== undefined && collisionNextParticle.id !== particle.id)) {
									collisionNextGridIndex = gridIndex;
									collisionX = true;

									if (collisionNextParticle !== undefined) {
										collisionNextType = collisionNextParticle.typeValue;
									} else {
										collisionNextType = gridData[gridIndex] & worldEncodingMaskSolidType;
									}
								}
							}

							// Calc: Collision - Y
							if (particle.velY !== 0 && posYInteger > -1 && collisionY !== true && posYInteger !== posYIntegerNext) {
								gridIndex = posXInteger * gridSideLength + posYIntegerNext;
								collisionNextParticle = particleMap.get(gridIndex);

								if (gridData[gridIndex] !== 0 || (collisionNextParticle !== undefined && collisionNextParticle.id !== particle.id)) {
									collisionNextGridIndex = gridIndex;
									collisionY = true;

									if (collisionNextParticle !== undefined) {
										collisionNextType = collisionNextParticle.typeValue;
									} else {
										collisionNextType = gridData[gridIndex] & worldEncodingMaskSolidType;
									}
								}
							}

							// Don't calc if X or Y are already interacting with the particle
							if (particle.velX !== 0 && particle.velY !== 0 && posYInteger > -1 && collisionX !== true && collisionY !== true) {
								gridIndex = posXIntegerNext * gridSideLength + posYIntegerNext;
								collisionNextParticle = particleMap.get(gridIndex);

								if (gridData[gridIndex] !== 0 || (collisionNextParticle !== undefined && collisionNextParticle.id !== particle.id)) {
									collisionNextGridIndex = gridIndex;
									collisionX = true;
									collisionY = true;

									if (collisionNextParticle !== undefined) {
										collisionNextType = collisionNextParticle.typeValue;
									} else {
										collisionNextType = gridData[gridIndex] & worldEncodingMaskSolidType;
									}
								}
							}
						}

						// Calc: Collisions
						if (collisionX === true || collisionY === true) {
							// Check if the particle is colliding with a weapon in the map
							if (particle.type === ParticleType.TANK) {
								console.log('lol');
							} else if (
								particle.type === ParticleType.WEAPON ||
								(collisionNextParticle === undefined && (collisionNextType & SolidTypeMuxWeapon) !== 0)
							) {
								if (particle.type === ParticleType.WEAPON) {
									// Weapon particle exploded
									collisionWeapons.pushEnd({
										id: particle.id,
										gridIndex: posXInteger * gridSideLength + posYInteger,
										type: particle.typeValue,
									});

									particleMapUpdate = false;
									particles.remove(particle.node);
									if (particlePool.length < settingsParticlePoolSize) {
										// Recover the particle if the pool is low
										particlePool.pushEndNode(particle.node);
									}
								} else {
									// Weapon embedded in the map exploded
									collisionWeapons.pushEnd({
										gridIndex: collisionNextGridIndex,
										type: <WeaponType>SolidTypeWeaponMap[collisionNextType],
									});

									gridData[collisionNextGridIndex] = 0;
									gridUpdate = true;
								}
							} else if (particle.type === ParticleType.SOLID) {
								if (particle.typeValue === SolidType.DIRT || particle.typeValue === SolidType.ROCK) {
									// console.log('COLLISION', particle.typeValue === SolidType.DIRT ? 'DIRT' : 'ROCK', particle.id);
									switch (collisionNextType) {
										case SolidType.DIRT:
											if (collisionNextParticle !== undefined) {
												// console.log('  >> ON DIRT A');
												if (collisionX === true) {
													particle.posX = posXInteger;
													particle.velX *= 0.5;
													collisionNextParticle.velX += particle.velX;
												}
												if (collisionY === true) {
													particle.posY = posYInteger;
													particle.velY *= 0.5;
													collisionNextParticle.velY += particle.velY;
												}
											} else {
												// console.log('  >> ON DIRT B');
												collisionNextResultHardStop = true;

												/**
												 * Dirt ceiling collapse
												 */
												yNext = collisionNextGridIndex % gridSideLength;
												if (collisionY === true && particle.velY > 0) {
													gridIndex = collisionNextGridIndex;
													xNext = (collisionNextGridIndex - yNext) / gridSideLength;
													for (; yNext > -1; gridIndex--, yNext--) {
														if (
															particleMap.has(gridIndex) === true ||
															(gridData[gridIndex] & worldEncodingMaskHealth) === 0 ||
															(gridData[gridIndex] & worldEncodingMaskSolidType) !== SolidType.DIRT
														) {
															break;
														}

														// Convert grid solid to particle
														particlePoolInstance = particleFromPool(
															gridIndex,
															(gridData[gridIndex] & worldEncodingMaskHealth) >> worldEncodingShiftHealth,
															ParticleType.SOLID,
															gridData[gridIndex] & worldEncodingMaskSolidType,
															xNext,
															yNext,
														);

														// Done
														gridData[gridIndex] = 0;
														gridUpdate = true;
													}
												}
											}
											break;
										case SolidType.LAVA:
											// console.log('  >> ON LAVA');
											if (collisionNextParticle === undefined) {
												console.error('MainCalc > collision: DIRT on LAVA failed');
												if (particleMapUpdate === true) {
													particleMap.set(particle.gridIndex, particle);
												}
												particleNode = particleNodeNext;
												continue;
											}

											if (particle.typeValue === SolidType.DIRT) {
												collisionNextResultHardStop = true;
												particle.typeValue = SolidType.LAVA;

												if (collisionX === true) {
													particle.posX = posXInteger;
													particle.velX = 0;
												}
												if (collisionY === true) {
													particle.posY = posYInteger;
													particle.velY = 0;
												}
											} else {
												// ROCK
												collisionNextResultLiquidSwap = true;
											}
											break;
										case SolidType.ROCK:
											// console.log('  >> ON ROCK');
											collisionNextResultHardStop = true;
											break;
										case SolidType.WATER:
											// console.log('  >> ON WATER');
											collisionNextResultLiquidSwap = true;
											break;
									}
								} else if (particle.typeValue === SolidType.LAVA || particle.typeValue === SolidType.WATER) {
									if (particle.typeValue === SolidType.LAVA) {
										switch (collisionNextType) {
											case SolidType.DIRT:
											case SolidType.ROCK:
												// console.log('COLLISION', 'LAVA > DIRT/ROCK', particle.id);
												collisionNextResultHardStop = true;
												break;
											case SolidType.LAVA:
												// console.log('COLLISION', 'LAVA > LAVA', particle.id);
												if (collisionNextParticle !== undefined) {
													if (collisionX === true) {
														particle.posX = posXInteger;
														particle.velX *= 0.5;
														collisionNextParticle.velX += particle.velX;
													}
													if (collisionY === true) {
														gridIndex = (collisionNextParticle.posX | 0) * gridSideLength + (collisionNextParticle.posY | 0);

														// Splash
														if (
															Math.abs(particle.velY) > physicsSplashesVelocityMin &&
															particleMap.has(gridIndex - 3) !== true &&
															particleMap.has(gridIndex - 2) !== true &&
															particleMap.has(gridIndex + 1) === true
														) {
															xNext = collisionNextParticle.posX | 0;
															yNext = collisionNextParticle.posY | 0;

															if (timestampNow - physicsSplashAudioTimestamp > physicsSplashAudioLimitInMs) {
																physicsSplashAudioTimestamp = timestampNow;

																if (Math.abs(particle.velY) > 0.8) {
																	volumeModifier = 3;
																} else if (Math.abs(particle.velY) > 0.4) {
																	volumeModifier = 2;
																} else {
																	volumeModifier = 1;
																}

																if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
																	audioPlay(
																		AssetCategory.AUDIO_EFFECT,
																		AssetCategoryEffect.WATER_SPLASH_01,
																		volumeModifier,
																		collisionNextParticle.gridIndex,
																	);
																} else {
																	audioPlay(
																		AssetCategory.AUDIO_EFFECT,
																		AssetCategoryEffect.WATER_SPLASH_02,
																		volumeModifier,
																		collisionNextParticle.gridIndex,
																	);
																}
															}
															physicsSplashes.push(
																((xNext & 0x3ff) << 22) |
																	((yNext & 0x3ff) << 12) |
																	((collisionNextParticle.typeValue & 0xff) << 4) |
																	Math.min(15, Math.abs(particle.velY * 10) | 0),
															);
														}

														particle.posY = posYInteger;
														particle.velY *= 0.5;
														collisionNextParticle.velY += particle.velY;
													}
												}
												break;
											case SolidType.WATER:
												// console.log('COLLISION', 'LAVA > WATER', particle.id);

												// Convert LAVA to ROCK
												particle.typeValue = SolidType.ROCK;

												// Half the time the water evaporates
												if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
													if (collisionNextParticle !== undefined) {
														particleMap.delete(collisionNextParticle.gridIndex);
														particles.remove(collisionNextParticle.node);
														if (particleNodeNext === collisionNextParticle.node) {
															particleNodeNext = undefined;
														}
														if (particlePool.length < settingsParticlePoolSize) {
															// Recover the particle if the pool is low
															particlePool.pushEndNode(collisionNextParticle.node);
														}
													}
												} else {
													collisionNextResultLiquidSwap = true;
												}
												break;
										}
									} else {
										switch (collisionNextType) {
											case SolidType.DIRT:
											case SolidType.ROCK:
												// console.log('COLLISION', 'WATER > SOLID', particle.id);
												collisionNextResultHardStop = true;
												break;
											case SolidType.LAVA:
												// console.log('COLLISION', 'WATER > LAVA', particle.id);
												// Convert LAVA to ROCK and Remove water
												if (collisionNextParticle !== undefined) {
													collisionNextParticle.typeValue = SolidType.ROCK;
												}

												particles.remove(particle.node);
												if (particlePool.length < settingsParticlePoolSize) {
													// Recover the particle if the pool is low
													particlePool.pushEndNode(particle.node);
												}
												particleNode = particleNodeNext;
												continue;
											case SolidType.WATER:
												// console.log('COLLISION', 'WATER > WATER', particle.id);
												if (collisionNextParticle !== undefined) {
													if (collisionX === true) {
														particle.posX = posXInteger;
														particle.velX *= 0.5;
														collisionNextParticle.velX += particle.velX;
													}
													if (collisionY === true) {
														gridIndex = (collisionNextParticle.posX | 0) * gridSideLength + (collisionNextParticle.posY | 0);
														if (
															Math.abs(particle.velY) > physicsSplashesVelocityMin &&
															particleMap.has(gridIndex - 3) !== true &&
															particleMap.has(gridIndex - 2) !== true &&
															particleMap.has(gridIndex + 1) === true
														) {
															xNext = collisionNextParticle.posX | 0;
															yNext = collisionNextParticle.posY | 0;

															// Splash
															if (timestampNow - physicsSplashAudioTimestamp > physicsSplashAudioLimitInMs) {
																physicsSplashAudioTimestamp = timestampNow;

																if (Math.abs(particle.velY) > 0.8) {
																	volumeModifier = 3;
																} else if (Math.abs(particle.velY) > 0.4) {
																	volumeModifier = 2;
																} else {
																	volumeModifier = 1;
																}

																if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
																	audioPlay(
																		AssetCategory.AUDIO_EFFECT,
																		AssetCategoryEffect.WATER_SPLASH_01,
																		volumeModifier,
																		collisionNextParticle.gridIndex,
																	);
																} else {
																	audioPlay(
																		AssetCategory.AUDIO_EFFECT,
																		AssetCategoryEffect.WATER_SPLASH_02,
																		volumeModifier,
																		collisionNextParticle.gridIndex,
																	);
																}
															}
															physicsSplashes.push(
																((xNext & 0x3ff) << 22) |
																	((yNext & 0x3ff) << 12) |
																	((collisionNextParticle.typeValue & 0xff) << 4) |
																	Math.min(15, Math.abs(particle.velY * 10) | 0),
															);
														}

														particle.posY = posYInteger;
														particle.velY *= 0.5;
														collisionNextParticle.velY += particle.velY;
													}
												}
												break;
										}
									}

									/**
									 * Liquid redistributions
									 */
									if (
										collisionY === true && // Falling collision
										collisionNextResultLiquidSwap !== true &&
										posYIntegerNext > posYInteger // Colliding downwards
									) {
										x = particle.posX | 0;
										y = particle.posY | 0;
										gridIndex = x * gridSideLength;

										// Only calculate for the top-most layer of liquid
										physicsLiquidAvailable = true;
										particleLiquid = particleMap.get(gridIndex + (y - 1));
										if (particleLiquid === undefined || particleLiquid.typeValue !== particle.typeValue) {
											// Water column must be resting on the ground
											physicsLiquidAvailable = false;
											for (yNext = y + 1; yNext < gridYLimit; yNext++) {
												gridIndexEff = gridIndex + yNext;

												if (gridData[gridIndexEff] !== 0) {
													physicsLiquidAvailable = true;
													yNext--; // Offset to reference the last y value before reaching the ground
													break;
												} else if (particleMap.has(gridIndexEff) !== true) {
													break;
												}
											}

											// Exception for bedrock at the bottom of the map
											if (worldBedrock === true && yNext === gridYLimit) {
												physicsLiquidAvailable = true;
												yNext--;
											}

											if (physicsLiquidAvailable === true) {
												// Same-type redistribution
												if (collisionNextType === particle.typeValue) {
													// Random initial direction
													if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
														physicsLiquidDirection = physicsLiquidDirections[0];
														physicsLiquidDirections[0] = physicsLiquidDirections[1];
														physicsLiquidDirections[1] = physicsLiquidDirection;
													}

													// Iterate from the bottom to the top to find an available position
													physicsLiquidMoved = false;
													for (; yNext !== y; yNext--) {
														// Iterate left and right to find an available position
														for (physicsLiquidDirection of physicsLiquidDirections) {
															physicsLiquidOverAirCount = 0;

															// Iterate in a horizontal direction to find an available position
															// xNext = x + direction so as to not reference the immediate vertical column of liquids
															for (
																xNext = x + physicsLiquidDirection;
																settingsEdgesWrap === true ? xNext !== x : xNext !== -1 && xNext !== gridSideLength;
																xNext += physicsLiquidDirection
															) {
																if (settingsEdgesWrap === true && (xNext === -1 || xNext === gridSideLength)) {
																	if (xNext === -1) {
																		xNext = gridSideLength - 1;
																	} else {
																		xNext = 0;
																	}
																}
																gridIndex = xNext * gridSideLength + yNext;

																// Check if the next position is a particle
																particleLiquid = particleMap.get(gridIndex);
																if (particleLiquid !== undefined) {
																	if (particle.typeValue === particleLiquid.typeValue) {
																		// How far out over the air are we stretching?
																		if (gridData[gridIndex + 1] === 0 && particleMap.has(gridIndex + 1) !== true) {
																			physicsLiquidOverAirCount++;

																			// Limit how wide a waterfall of liquids can be based on the height of the original particle
																			// Randomize effect to simulate turbulence
																			if (
																				randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true ||
																				physicsLiquidOverAirCount >= yNext - y
																			) {
																				break;
																			}
																		}

																		continue;
																	}

																	// Lava collides with water
																	if (particle.typeValue === SolidType.LAVA && particleLiquid.typeValue === SolidType.WATER) {
																		particle.typeValue = SolidType.ROCK;

																		// Move Particle to new position
																		collisionNextResultHardStop = false;
																		particle.posX = xNext + (particle.posX % 1);
																		particle.posY = yNext + (particle.posY % 1);

																		xVel = particle.velX < 0 ? -particle.velX : particle.velX;
																		if (xVel < physicsLiquidDirectionMomentumMax) {
																			particle.velX += physicsLiquidDirectionMomentum * physicsLiquidDirection;
																		}

																		// Remove the water particle
																		particleMap.delete(particleLiquid.gridIndex);
																		particles.remove(particleLiquid.node);
																		if (particlePool.length < settingsParticlePoolSize) {
																			// Recover the particle if the pool is low
																			particlePool.pushEndNode(particleLiquid.node);
																		}
																		if (particleNodeNext === particleLiquid.node) {
																			particleNodeNext = undefined;
																		}

																		physicsLiquidMoved = true;
																		break;
																	}

																	// Water collides with Lava
																	if (particle.typeValue === SolidType.WATER && particleLiquid.typeValue === SolidType.LAVA) {
																		particleLiquid.typeValue = SolidType.ROCK;

																		// Half the time the water evaporates
																		if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
																			particleMapUpdate = false;
																			particles.remove(particle.node);
																			if (particlePool.length < settingsParticlePoolSize) {
																				// Recover the particle if the pool is low
																				particlePool.pushEndNode(particle.node);
																			}
																			physicsLiquidMoved = true;
																			break;
																		}
																	}

																	// Next position not available in this direction
																	break;
																} else if (gridData[gridIndex] !== 0) {
																	// Next position not available in this direction
																	break;
																} else {
																	// Move Particle to new position
																	collisionNextResultHardStop = false;
																	particle.posX = xNext + (particle.posX % 1);
																	particle.posY = yNext + (particle.posY % 1);

																	xVel = particle.velX < 0 ? -particle.velX : particle.velX;
																	if (xVel < physicsLiquidDirectionMomentumMax) {
																		particle.velX += physicsLiquidDirectionMomentum * physicsLiquidDirection;
																	}

																	physicsLiquidMoved = true;
																	break;
																}
															}

															// Water was repositioned, exit the loop
															if (physicsLiquidMoved === true) {
																break;
															}
														}

														// Water was repositioned, exit the loop
														if (physicsLiquidMoved === true) {
															break;
														}
													}
												} else if (y < gridYLimit) {
													// Different-type redistribution
													// Random initial direction
													if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
														physicsLiquidDirection = physicsLiquidDirections[0];
														physicsLiquidDirections[0] = physicsLiquidDirections[1];
														physicsLiquidDirections[1] = physicsLiquidDirection;
													}

													for (physicsLiquidDirection of physicsLiquidDirections) {
														xNext = x + physicsLiquidDirection;
														if (settingsEdgesWrap === true && (xNext === -1 || xNext === gridSideLength)) {
															if (xNext === -1) {
																xNext = gridSideLength - 1;
															} else {
																xNext = 0;
															}
														}
														gridIndex = xNext * gridSideLength + y;

														// Check if the next position is a particle
														particleLiquid = particleMap.get(gridIndex);
														if (particleLiquid !== undefined) {
															// Check if the next same liquid position is stackable for redistribution
															if (particle.typeValue === particleLiquid.typeValue) {
																xNext += physicsLiquidDirection;
																if (settingsEdgesWrap === true && (xNext === -1 || xNext === gridSideLength)) {
																	if (xNext === -1) {
																		xNext = gridSideLength - 1;
																	} else {
																		xNext = 0;
																	}
																}
																gridIndex = xNext * gridSideLength + y;

																particleLiquid = particleMap.get(gridIndex);
																if (particleLiquid === undefined && gridData[gridIndex] === 0) {
																	// Move Particle to new position
																	collisionNextResultHardStop = false;
																	particle.posX += physicsLiquidDirection * 2;

																	xVel = particle.velX < 0 ? -particle.velX : particle.velX;
																	if (xVel < physicsLiquidDirectionMomentumMax) {
																		particle.velX += physicsLiquidDirectionMomentum * physicsLiquidDirection;
																	}

																	physicsLiquidMoved = true;
																}
															}

															break;
														} else if (gridData[gridIndex] === 0) {
															// Move Particle to new position
															collisionNextResultHardStop = false;
															particle.posX += physicsLiquidDirection;

															xVel = particle.velX < 0 ? -particle.velX : particle.velX;
															if (xVel < physicsLiquidDirectionMomentumMax) {
																particle.velX += physicsLiquidDirectionMomentum * physicsLiquidDirection;
															}

															physicsLiquidMoved = true;
															break;
														}
													}
												}
											}
										}
									}
								}

								// Calc: Hard Stop
								if (collisionNextResultHardStop === true) {
									// console.log('    >> HARD STOP', collisionX, collisionY);
									collisionNextResultHardStop = false;

									if (collisionX === true && collisionY === true) {
										particle.posX = posXInteger;
										particle.posY = posYInteger;
										particle.velX = 0;
										particle.velY = 0;

										posXIntegerNext = posXInteger;
										posYIntegerNext = posYInteger;
									} else if (collisionX === true) {
										particle.posX = posXInteger;
										particle.velX = 0;
										particle.velY *= physicsResistanceSecondary;

										posXIntegerNext = posXInteger;
									} else {
										particle.velX *= physicsResistanceSecondary;
										particle.posY = posYInteger;
										particle.velY = 0;

										posYIntegerNext = posYInteger;
									}
								}

								// Calc: Liquid Swap (swap liquid with solid as solid moves through the liquid)
								if (collisionNextResultLiquidSwap === true) {
									collisionNextResultLiquidSwap = false;

									if (collisionNextParticle === undefined) {
										console.error('MainCalc > collision: Liquid swap failed');
									} else {
										// console.log(
										// 	'    >> LIQUID SWAP',
										// 	collisionX,
										// 	collisionY,
										// 	particle.posX | 0,
										// 	particle.posY | 0,
										// 	collisionNextParticle.posX | 0,
										// 	collisionNextParticle.posY | 0,
										// );

										// Mapping: Remove
										particleMap.delete(collisionNextParticle.gridIndex);

										// Position
										if (collisionX === true) {
											particle.posX = posXIntegerNext + (particle.posX % 1);
											collisionNextParticle.posX = posXInteger + (collisionNextParticle.posX % 1);

											particle.velX *= physicsResistanceLiquidSurfaceTensionX;
										}

										if (collisionY === true) {
											particle.posY = posYIntegerNext + (particle.posY % 1);
											collisionNextParticle.posY = posYInteger + (collisionNextParticle.posY % 1);
										}

										// Mapping: Set
										collisionNextParticle.gridIndex = posXInteger * gridSideLength + posYInteger;
										particleMap.set(collisionNextParticle.gridIndex, collisionNextParticle);

										// Surface Tension
										if (collisionY === true) {
											particleLiquid = particleMap.get(collisionNextParticle.gridIndex - 1);
											if (
												particleLiquid === undefined ||
												particleLiquid.type !== ParticleType.SOLID ||
												(particleLiquid.typeValue !== SolidType.LAVA && particleLiquid.typeValue !== SolidType.WATER)
											) {
												xNext = collisionNextParticle.posX | 0;
												yNext = collisionNextParticle.posY | 0;

												// Splash
												if (timestampNow - physicsSplashAudioTimestamp > physicsSplashAudioLimitInMs) {
													physicsSplashAudioTimestamp = timestampNow;

													if (Math.abs(particle.velY) > 0.8) {
														volumeModifier = 2;
													} else if (Math.abs(particle.velY) > 0.4) {
														volumeModifier = 1.5;
													} else {
														volumeModifier = 1;
													}

													if (randomNumbers[randomNumbersIndex++ % randomNumberLength] > 0.5 === true) {
														audioPlay(
															AssetCategory.AUDIO_EFFECT,
															AssetCategoryEffect.WATER_SPLASH_01,
															volumeModifier,
															collisionNextParticle.gridIndex,
														);
													} else {
														audioPlay(
															AssetCategory.AUDIO_EFFECT,
															AssetCategoryEffect.WATER_SPLASH_02,
															volumeModifier,
															collisionNextParticle.gridIndex,
														);
													}
												}
												physicsSplashes.push(
													((xNext & 0x3ff) << 22) |
														((yNext & 0x3ff) << 12) |
														((collisionNextParticle.typeValue & 0xff) << 4) |
														Math.min(15, Math.abs(particle.velY * 10) | 0),
												);

												// Water column must be resting on the ground
												gridIndex = xNext * gridSideLength;
												physicsLiquidAvailable = false;
												for (yNext = yNext + 2; yNext < gridYLimit; yNext++) {
													gridIndexEff = gridIndex + yNext;

													if (gridData[gridIndexEff] !== 0) {
														physicsLiquidAvailable = true;
														yNext--; // Offset to reference the last y value before reaching the ground
														break;
													} else if (particleMap.has(gridIndexEff) !== true) {
														break;
													}
												}

												if (physicsLiquidAvailable === true) {
													yVel = particle.velY < 0 ? -particle.velY : particle.velY;
													if (yVel > physicsResistanceLiquidLimitY) {
														particle.velY *= physicsResistanceLiquidSurfaceTensionY;
													}
												}
											}
										}
									}
								}
							}

							// Calc: Final gridIndex
							particle.gridIndex = (particle.posX | 0) * gridSideLength + (particle.posY | 0);

							// Calc: Rounding Errors in Floating Point numbers
							xVel = particle.velX < 0 ? -particle.velX : particle.velX;
							if (xVel <= physicsVelocityMin) {
								particle.velX = 0;
							}
							yVel = particle.velY < 0 ? -particle.velY : particle.velY;
							if (yVel <= physicsVelocityMin) {
								particle.velY = 0;
							}

							// Calc: Convert Particle To Grid (bricking)
							if (
								particle.type === ParticleType.SOLID &&
								(particle.typeValue === SolidType.DIRT || particle.typeValue === SolidType.ROCK) &&
								collisionNextParticle === undefined && // make sure solids don't brick unless colliding with non-particles
								particle.velX === 0 &&
								particle.velY === 0
							) {
								// console.log('  >> BRICK IT', SolidType[particle.typeValue], particle.posX | 0, particle.posY | 0);
								gridData[particle.gridIndex] = (particle.health << worldEncodingShiftHealth) | particle.typeValue;
								gridUpdate = true;

								particleMapUpdate = false;
								particles.remove(particle.node);
								if (particlePool.length < settingsParticlePoolSize) {
									// Recover the particle if the pool is low
									particlePool.pushEndNode(particle.node);
								}
							}

							// Calc: Weapons
							if (collisionWeapons.length !== 0) {
								weaponAudioCount = 0;

								// Add new explosions to the end of the linked list to chain explosions
								collisionWeapon = collisionWeapons.popStart();
								while (collisionWeapon !== undefined) {
									// Meta
									gridIndex = collisionWeapon.gridIndex;
									weaponType = collisionWeapon.type;
									weaponTypeProperty = weaponTypeProperties[weaponType];

									// Meta: Extended
									weaponDetonationAtomizeRadius = weaponTypeProperty.detonationAtomizeRadius;
									weaponDetonationExplosiveRadius = weaponTypeProperty.detonationExplosiveRadius;
									weaponDamageArmor = weaponTypeProperty.damageArmor;
									weaponDamageExplosive = weaponTypeProperty.damageExplosive;
									weaponDamageStandard = weaponTypeProperty.damageStandard;

									// Send for animation
									explosions.push(collisionWeapon);

									// Audio
									if (weaponAudioCount < 5) {
										weaponAudioCount++;

										setTimeout(() => {
											randomNumber =
												((randomNumbers[randomNumbersIndex++ % randomNumberLength] * (assetCategoryEffectExplosions.length - 1)) | 0) +
												1;
											audioPlay(AssetCategory.AUDIO_EFFECT, assetCategoryEffectExplosions[randomNumber], 1.5, gridIndex);
										}, 60 * weaponAudioCount);
									}

									// Calc: Explosion
									y = gridIndex % gridSideLength;
									x = (gridIndex - y) / gridSideLength;
									for (
										xCalc = x - weaponDetonationExplosiveRadius, xNext = x - weaponDetonationExplosiveRadius;
										xCalc < x + weaponDetonationExplosiveRadius;
										xCalc++, xNext++
									) {
										if (settingsEdgesWrap === true && (xNext < 0 || xNext >= gridSideLength)) {
											if (xNext < 0) {
												xNext += gridSideLength;
											} else {
												xNext %= gridSideLength;
											}
										}
										xNextIndex = xNext * gridSideLength;

										for (yNext = y - weaponDetonationExplosiveRadius; yNext < y + weaponDetonationExplosiveRadius; yNext++) {
											gridIndexEff = xNextIndex + yNext;

											/**
											 * Grid
											 */
											if ((gridData[gridIndexEff] & worldEncodingMaskHealth) !== 0) {
												distance = (((xCalc - x) ** 2 + (yNext - y) ** 2) ** 0.5) | 0;

												if (weaponDetonationAtomizeRadius !== 0 && distance <= weaponDetonationAtomizeRadius) {
													// Trigger a weapon?
													collisionNextType = gridData[gridIndexEff] & worldEncodingMaskSolidType;
													if ((collisionNextType & SolidTypeMuxWeapon) !== 0) {
														collisionWeapons.pushEnd({
															gridIndex: gridIndexEff,
															type: <WeaponType>SolidTypeWeaponMap[collisionNextType],
														});
													}

													// Elements within this distance are instantly deleted
													gridData[gridIndexEff] = 0;
													gridUpdate = true;
												} else if (weaponDetonationExplosiveRadius !== 0 && distance <= weaponDetonationExplosiveRadius) {
													// Trigger a weapon?
													collisionNextType = gridData[gridIndexEff] & worldEncodingMaskSolidType;
													if ((collisionNextType & SolidTypeMuxWeapon) !== 0) {
														collisionWeapons.pushEnd({
															gridIndex: gridIndexEff,
															type: <WeaponType>SolidTypeWeaponMap[collisionNextType],
														});
													} else {
														// Elements within this distance are energized
														switch (collisionNextType) {
															case SolidType.DIRT:
															case SolidType.LAVA:
															case SolidType.WATER:
																weaponDetonationEnergize = true;

																// New particle
																collisionNextParticle = particleFromPool(
																	gridIndexEff,
																	(gridData[gridIndexEff] & worldEncodingMaskHealth) >> worldEncodingShiftHealth,
																	ParticleType.SOLID,
																	collisionNextType,
																	xNext,
																	yNext,
																);
																gridData[gridIndexEff] = 0;
																gridUpdate = true;
																break;
															case SolidType.ROCK:
																break;
														}
													}
												}
											} else {
												/**
												 * Particle
												 */
												collisionNextParticle = particleMap.get(gridIndexEff);
												if (collisionNextParticle !== undefined) {
													collisionNextType = collisionNextParticle.type;

													if (collisionNextType === ParticleType.SOLID) {
														/**
														 * Particle: Solid
														 */
														if (weaponDetonationAtomizeRadius !== 0 && distance <= weaponDetonationAtomizeRadius) {
															// Elements within this distance are instantly deleted

															particleMap.delete(collisionNextParticle.gridIndex);
															particles.remove(collisionNextParticle.node);
															if (particleNodeNext === collisionNextParticle.node) {
																particleNodeNext = undefined;
															}
															if (particlePool.length < settingsParticlePoolSize) {
																// Recover the particle if the pool is low
																particlePool.pushEndNode(collisionNextParticle.node);
															}
														} else if (weaponDetonationExplosiveRadius !== 0 && distance <= weaponDetonationExplosiveRadius) {
															// Elements within this distance are energized

															gridUpdate = true;
															switch (collisionNextParticle.typeValue) {
																case SolidType.DIRT:
																case SolidType.LAVA:
																case SolidType.WATER:
																	weaponDetonationEnergize = true;
																	break;
																case SolidType.ROCK:
																	break;
															}
														}
													} else if (collisionNextType === ParticleType.WEAPON) {
														/**
														 * Particle: Weapon
														 */
														collisionWeapons.pushEnd({
															gridIndex: collisionNextParticle.gridIndex,
															type: collisionNextParticle.typeValue,
														});

														// Remove weapon particle
														particleMap.delete(collisionNextParticle.gridIndex);
														particles.remove(collisionNextParticle.node);
														if (particleNodeNext === collisionNextParticle.node) {
															particleNodeNext = undefined;
														}
														if (particlePool.length < settingsParticlePoolSize) {
															// Recover the particle if the pool is low
															particlePool.pushEndNode(collisionNextParticle.node);
														}
													}
												}
											}

											// Energize Particle
											if (weaponDetonationEnergize === true && collisionNextParticle !== undefined) {
												weaponDetonationEnergize = false;

												// Determine direction of interaction
												arcTan = mathAtan2(yNext - y, x - xNext) + GamingCanvasConstPI_1_000;
												if (arcTan < 0) {
													arcTan += GamingCanvasConstPI_2_000;
												} else if (arcTan >= GamingCanvasConstPI_2_000) {
													arcTan -= GamingCanvasConstPI_2_000;
												}
												collisionNextParticle.arctan = arcTan;

												// Energize particle momentum
												force = (weaponDetonationExplosiveRadius / distance) * 0.25;
												forceX = force * mathCos(arcTan);
												forceY = force * mathSin(arcTan);

												if (Math.abs(collisionNextParticle.velX + forceX) < forceVelMax) {
													// Correct x force when edge wrapping
													if (
														settingsEdgesWrap === true &&
														Math.abs(collisionNextParticle.posX - x) > weaponDetonationExplosiveRadius
													) {
														collisionNextParticle.velX -= forceX;
													} else {
														collisionNextParticle.velX += forceX;
													}
												}
												if (Math.abs(collisionNextParticle.velY + forceY) < forceVelMax) {
													collisionNextParticle.velY += forceY;
												}
											}
										}
									}

									// Done
									collisionWeapon = collisionWeapons.popStart();
								}
							}
						}
					}

					// Done
					if (particleMapUpdate === true) {
						particleMap.set(particle.gridIndex, particle);
					}
					if (particleNode.next !== undefined && particleNode.next.data.id === particleNode.data.id) {
						console.error('MainCalc: cyclical loop detected');
						particles.remove(particle.node);
						if (particlePool.length < settingsParticlePoolSize) {
							// Recover the particle if the pool is low
							particlePool.pushEndNode(particle.node);
						}
						break;
					}
					particleNode = particleNodeNext;
				}

				// Done
				statAll.watchStop();
			}

			/**
			 * Audio (Pan and Volume)
			 */
			// if (timestampNow - timestampAudio > 20) {
			// 	statAudio.watchStart();
			// 	audioPostStack = new Array();
			// 	timestampAudio = timestampNow;

			// 	for (audioInstance of audio.values()) {

			// 	// 	// Buffer for audio engine thread push
			// 	// 	audioPostStack.push({
			// 	// 		cmd: CalcMainBusOutputCmd.AUDIO,
			// 	// 		data: {
			// 	// 			instance: audioInstance.instance,
			// 	// 			pan: x,
			// 	// 			volume:
			// 	// 				(<AssetPropertiesAudio>assetsAudio.get(audioInstance.assetId)).volume *
			// 	// 				GamingCanvasUtilScale(distance, 0, audioDistanceMax, 1, 0),
			// 	// 		},
			// 	// 	});
			// 	}

			// 	// // Push to audio engine thread
			// 	// CalcMainEngine.post(audioPostStack);

			// 	statAudio.watchStop();
			// }

			// Stats
			if (timestampNow - timestampStats > 999) {
				timestampStats = timestampNow;

				statAllRaw = <Float32Array>statAll.encode();
				statAudioRaw = <Float32Array>statAudio.encode();

				// console.log('particleCount', particles.length, particlePool.length);

				// Output
				WorkerMainCalcEngine.post(
					[
						{
							cmd: WorkerMainCalcBusOutputCmd.STATS,
							data: {
								all: statAllRaw,
								audio: statAudioRaw,
								particleCount: particles.length,
								particlePoolSize: particlePool.length,
							},
						},
					],
					[statAllRaw.buffer],
				);
			}

			// Video
			timestampFPSDelta = timestampNow - timestampFPSThen;
			if ((gridUpdate === true || particles.length !== 0) && timestampFPSDelta >= settingsFPMS) {
				buffers.length = 0;
				// More accurately calculate for more stable FPS
				timestampFPSThen = timestampNow - (timestampFPSDelta % settingsFPMS);

				// Encode: Grid
				if (gridUpdate === true) {
					gridUpdate = false;

					gridClone = grid.clone();
					buffers.push(gridClone.data.buffer);
				} else {
					gridClone = undefined;
				}

				// Encode: Particles
				if (particles.length > 0) {
					particleNode = particles.start;
					particle = (<GamingCanvasDoubleLinkedListNode<Particle<any>>>particleNode).data;
					particlesEncoded = new Uint32Array(particles.length);
					particlesEncodedLast = true;

					// Encode
					for (i = 0; i < particlesEncoded.length; i++) {
						particlesEncoded[i] =
							(particle.health << particleEncodingShiftHealth) |
							(particle.type << particleEncodingShiftType) |
							(particle.typeValue << particleEncodingShiftTypeValue) |
							((particle.posX | 0) << particleEncodingShiftX) |
							(particle.posY | 0);

						// Done
						particleNode = (<GamingCanvasDoubleLinkedListNode<Particle<any>>>particleNode).next;
						if (particleNode !== undefined) {
							particle = (<GamingCanvasDoubleLinkedListNode<Particle<any>>>particleNode).data;
						}
					}
					buffers.push(particlesEncoded.buffer);
				} else {
					if (particlesEncodedLast === true) {
						// Broadcast that there are no particles (only once)
						particlesEncodedLast = false;

						particlesEncoded = new Uint32Array(0);
						buffers.push(particlesEncoded.buffer);
					} else {
						// Nothing to do
						particlesEncoded = undefined;
					}
				}

				// Encode: Splashes
				if (physicsSplashes.length !== 0) {
					physicsSplashesEncoded = Uint32Array.from(physicsSplashes);
					buffers.push(physicsSplashesEncoded.buffer);

					physicsSplashes.length = 0;
				} else {
					physicsSplashesEncoded = undefined;
				}

				// Upload grid
				WorkerMainCalcEngine.post(
					[
						{
							cmd: WorkerMainCalcBusOutputCmd.DATA,
							data: {
								explosions: explosions.length !== 0 ? explosions : undefined,
								grid: gridClone,
								particles: particlesEncoded,
								splashes: physicsSplashesEncoded,
								worldSize: <WorldSize>gridSideLength,
							},
						},
					],
					buffers,
				);

				// Reset: Explosions
				if (explosions.length !== 0) {
					explosions.length = 0;
				}
			}
		};

		WorkerMainCalcEngine.animationFrameRequest = requestAnimationFrame(go);
	}
}
