import {
	GamingCanvas,
	GamingCanvasDoubleLinkedList,
	GamingCanvasDoubleLinkedListNode,
	GamingCanvasRenderStyle,
	GamingCanvasReport,
	GamingCanvasStat,
} from '../../gaming-canvas/main/index.js';
import { GamingCanvasGridCamera, GamingCanvasGridUint32Array, GamingCanvasGridViewport } from '../../gaming-canvas/modules/grid/index.js';
import { WeaponType, weaponTypeProperties, WeaponTypeProperty } from '../../models/weapon.model.js';
import { SolidType, World } from '../../models/world.model.js';
import { WorkerMainCalcBusOutputExplosion } from '../main-calc/main-calc.model.js';
import {
	WorkerEffectsVideoBusInputCmd,
	WorkerEffectsVideoBusInputDataCalc,
	WorkerEffectsVideoBusInputDataCalcHeightMaps,
	WorkerEffectsVideoBusInputDataInit,
	WorkerEffectsVideoBusInputDataSettings,
	WorkerEffectsVideoBusInputDataView,
	WorkerEffectsVideoBusInputPayload,
	WorkerEffectsVideoBusOutputCmd,
	WorkerEffectsVideoBusOutputPayload,
	WorkerEffectsVideoBusStats,
} from './effects-video.model.js';

/**
 * @author tknight-dev
 */

/*
 * Input: from Main Thread
 */
self.onmessage = (event: MessageEvent) => {
	const payload: WorkerEffectsVideoBusInputPayload = event.data;

	switch (payload.cmd) {
		case WorkerEffectsVideoBusInputCmd.CALC:
			WorkerEffectsVideoEngine.inputCalc(<WorkerEffectsVideoBusInputDataCalc>payload.data);
			break;
		case WorkerEffectsVideoBusInputCmd.CALC_HEIGHT_MAPS:
			WorkerEffectsVideoEngine.inputCalcHeightMaps(<WorkerEffectsVideoBusInputDataCalcHeightMaps>payload.data);
			break;
		case WorkerEffectsVideoBusInputCmd.INIT:
			WorkerEffectsVideoEngine.initialize(<WorkerEffectsVideoBusInputDataInit>payload.data);
			break;
		case WorkerEffectsVideoBusInputCmd.REPORT:
			WorkerEffectsVideoEngine.inputReport(<GamingCanvasReport>payload.data);
			break;
		case WorkerEffectsVideoBusInputCmd.SETTINGS:
			WorkerEffectsVideoEngine.inputSettings(<WorkerEffectsVideoBusInputDataSettings>payload.data);
			break;
		case WorkerEffectsVideoBusInputCmd.VIEW:
			WorkerEffectsVideoEngine.inputView(<WorkerEffectsVideoBusInputDataView>payload.data);
			break;
		case WorkerEffectsVideoBusInputCmd.WORLD:
			WorkerEffectsVideoEngine.inputWorld(<World>payload.data);
			break;
	}
};

interface Effect {
	id?: number;
	node: GamingCanvasDoubleLinkedListNode<Effect>;
	particleType: SolidType | WeaponType;
	randomSeed1: number;
	randomSeed2: number;
	timestamp: number;
	type: EffectType;
	velocity: number;
	x: number;
	y: number;
}

enum EffectType {
	EXPLOSION,
	SPLASH,
}

class WorkerEffectsVideoEngine {
	private static animationFrameRequest: number;
	private static calc: WorkerEffectsVideoBusInputDataCalc;
	private static calcHeightMapGrid: Uint32Array | undefined;
	private static calcHeightMapParticles: Uint32Array | undefined;
	private static calcHeightMapsNew: boolean;
	private static calcNew: boolean;
	private static world: World;
	private static worldNew: boolean;
	private static offscreenCanvas: OffscreenCanvas;
	private static offscreenCanvasContext: OffscreenCanvasRenderingContext2D;
	private static offscreenCanvasContextOptions: any = {
		alpha: true,
		antialias: false,
		depth: true,
		desynchronized: true,
		powerPreference: 'high-performance',
	};
	private static report: GamingCanvasReport;
	private static reportNew: boolean;
	private static settings: WorkerEffectsVideoBusInputDataSettings;
	private static settingsNew: boolean;
	private static stats: { [key: number]: GamingCanvasStat } = {};
	private static view: WorkerEffectsVideoBusInputDataView;
	private static viewNew: boolean;

	public static async initialize(data: WorkerEffectsVideoBusInputDataInit): Promise<void> {
		// Config: Canvas
		WorkerEffectsVideoEngine.offscreenCanvas = data.offscreenCanvas;
		WorkerEffectsVideoEngine.offscreenCanvasContext = data.offscreenCanvas.getContext(
			'2d',
			WorkerEffectsVideoEngine.offscreenCanvasContextOptions,
		) as OffscreenCanvasRenderingContext2D;

		// Config
		WorkerEffectsVideoEngine.inputReport(data.report);
		WorkerEffectsVideoEngine.inputWorld(data.world);
		WorkerEffectsVideoEngine.inputSettings(data as WorkerEffectsVideoBusInputDataSettings);
		WorkerEffectsVideoEngine.inputView(data as WorkerEffectsVideoBusInputDataView);

		// Stats
		WorkerEffectsVideoEngine.stats[WorkerEffectsVideoBusStats.ALL] = new GamingCanvasStat(50);

		// Done
		WorkerEffectsVideoEngine.animationLoop();
		WorkerEffectsVideoEngine.post([
			{
				cmd: WorkerEffectsVideoBusOutputCmd.INIT_COMPLETE,
				data: true,
			},
		]);
	}

	/*
	 * Input
	 */
	public static inputCalc(data: WorkerEffectsVideoBusInputDataCalc): void {
		WorkerEffectsVideoEngine.calc = data;
		WorkerEffectsVideoEngine.calcNew = true;
	}

	public static inputCalcHeightMaps(data: WorkerEffectsVideoBusInputDataCalcHeightMaps): void {
		WorkerEffectsVideoEngine.calcHeightMapGrid = data.heightMapGrid;
		WorkerEffectsVideoEngine.calcHeightMapParticles = data.heightMapParticles;
		WorkerEffectsVideoEngine.calcHeightMapsNew = true;
	}

	public static inputWorld(data: World): void {
		WorkerEffectsVideoEngine.world = data;
		WorkerEffectsVideoEngine.world.grid = GamingCanvasGridUint32Array.from(data.grid.data);
		WorkerEffectsVideoEngine.worldNew = true;
	}

	public static inputReport(data: GamingCanvasReport): void {
		WorkerEffectsVideoEngine.report = data;
		WorkerEffectsVideoEngine.reportNew = true;
	}

	public static inputSettings(data: WorkerEffectsVideoBusInputDataSettings): void {
		WorkerEffectsVideoEngine.settings = data;
		WorkerEffectsVideoEngine.settingsNew = true;
	}

	public static inputView(data: WorkerEffectsVideoBusInputDataView): void {
		WorkerEffectsVideoEngine.view = data;
		WorkerEffectsVideoEngine.viewNew = true;
	}

	/*
	 * Output: to Main Thread
	 */
	private static post(payloads: WorkerEffectsVideoBusOutputPayload[], data?: Transferable[]): void {
		self.postMessage(payloads, (data || []) as any);
	}

	/*
	 * Main Loop
	 */
	private static animationLoop(): void {
		let calc: number,
			distance: number,
			effect: Effect | undefined,
			effectIdCount: number = 0,
			effectNode: GamingCanvasDoubleLinkedListNode<Effect> | undefined,
			effectNodeNext: GamingCanvasDoubleLinkedListNode<Effect> | undefined,
			effects: GamingCanvasDoubleLinkedList<Effect> = new GamingCanvasDoubleLinkedList<Effect>(),
			effectsPool: GamingCanvasDoubleLinkedList<Effect> = new GamingCanvasDoubleLinkedList<Effect>(),
			effectsPoolSize: number = 200,
			effectStateRandom1: boolean,
			effectStateRandom2: boolean,
			effectStateTimer: boolean,
			effectTimestampDelta: number,
			explosion: WorkerMainCalcBusOutputExplosion,
			frameCount: number = 0,
			gradient: CanvasGradient,
			gridCamera: GamingCanvasGridCamera = new GamingCanvasGridCamera(),
			gridHeightMap: Uint32Array,
			gridSideLength: number,
			gridViewport: GamingCanvasGridViewport = new GamingCanvasGridViewport(1),
			gridViewportCellSizePx: number,
			gridViewportHeightStart: number,
			gridViewportHeightStartEff: number,
			gridViewportHeightStartPx: number,
			gridViewportHeightStopEff: number,
			gridViewportWidthStart: number,
			gridViewportWidthStartEff: number,
			gridViewportWidthStartPx: number,
			gridViewportWidthStopEff: number,
			gridYLimit: number,
			i: number,
			offscreenCanvas: OffscreenCanvas = WorkerEffectsVideoEngine.offscreenCanvas,
			offscreenCanvasContext: OffscreenCanvasRenderingContext2D = WorkerEffectsVideoEngine.offscreenCanvasContext,
			offscreenCanvasHeightPx: number = -1,
			offscreenCanvasWidthPx: number = -1,
			offscreenCanvasUniversalGradient: CanvasGradient,
			particlesHeightMap: Uint32Array,
			randomNumberLength: number = 100,
			randomNumbers: number[] = [...Array(randomNumberLength)].map((e) => Math.random()),
			randomNumbersIndex: number = 0,
			report: GamingCanvasReport = WorkerEffectsVideoEngine.report,
			settingsDebug: boolean,
			settingsFPMS: number = 16.666,
			settingsGammaCorrection: number,
			settingsGrayscale: boolean,
			settingsRenderStyle: GamingCanvasRenderStyle,
			splashHeight: number,
			splashOffset: number,
			splashWidth: number,
			statAll: GamingCanvasStat = WorkerEffectsVideoEngine.stats[WorkerEffectsVideoBusStats.ALL],
			statAllRaw: Float32Array,
			timestampDelta: number,
			timestampStats: number = performance.now(),
			timestampThen: number = performance.now(),
			weaponDetonationAtomizeRadius: number,
			weaponDetonationAtomizeDurationInMs: number = 200,
			weaponDetonationExplosiveRadius: number,
			weaponDetonationExplosiveDurationInMs: number = 400,
			weaponTypeProperty: WeaponTypeProperty,
			world: World,
			x: number,
			xNext: number,
			y: number,
			yNext: number,
			yMax: number;

		const go = (timestampNow: number) => {
			// Always start the request for the next frame first!
			WorkerEffectsVideoEngine.animationFrameRequest = requestAnimationFrame(go);

			// Timing
			timestampDelta = timestampNow - timestampThen;

			// Config
			if (WorkerEffectsVideoEngine.calcNew === true) {
				WorkerEffectsVideoEngine.calcNew = false;

				if (WorkerEffectsVideoEngine.calc.explosions !== undefined) {
					for (explosion of WorkerEffectsVideoEngine.calc.explosions) {
						// Pull from pool first
						effectNode = effectsPool.popStartNode();
						if (effectNode === undefined) {
							effectNode = {
								data: <Effect>{
									id: effectIdCount++,
								},
							};
							effectNode.data.node = effectNode;
						}
						effect = effectNode.data;

						// Config
						effect.id = explosion.id;
						effect.particleType = explosion.type;
						effect.randomSeed1 = randomNumbers[randomNumbersIndex++ % randomNumberLength];
						effect.randomSeed2 = randomNumbers[randomNumbersIndex++ % randomNumberLength];
						effect.timestamp = timestampNow;
						effect.type = EffectType.EXPLOSION;
						effect.velocity = 0;
						effect.y = explosion.gridIndex % gridSideLength;
						effect.x = (explosion.gridIndex - effect.y) / gridSideLength;

						// Done
						effects.pushEndNode(effectNode);
					}
				}

				if (WorkerEffectsVideoEngine.calc.splashes !== undefined) {
					for (i of WorkerEffectsVideoEngine.calc.splashes) {
						// Pull from pool first
						effectNode = effectsPool.popStartNode();
						if (effectNode === undefined) {
							effectNode = {
								data: <Effect>{
									id: effectIdCount++,
								},
							};
							effectNode.data.node = effectNode;
						}
						effect = effectNode.data;

						// Config
						effect.particleType = (i >> 4) & 0xff;
						effect.randomSeed1 = randomNumbers[randomNumbersIndex++ % randomNumberLength];
						effect.randomSeed2 = randomNumbers[randomNumbersIndex++ % randomNumberLength];
						effect.timestamp = timestampNow;
						effect.type = EffectType.SPLASH;
						effect.velocity = (i & 0xf) / 10;
						effect.x = (i >> 22) & 0x3ff;
						effect.y = (i >> 12) & 0x3ff;

						// Done
						effects.pushEndNode(effectNode);
					}
				}
			}

			if (WorkerEffectsVideoEngine.calcHeightMapsNew === true) {
				WorkerEffectsVideoEngine.calcHeightMapsNew = false;
				if (WorkerEffectsVideoEngine.calcHeightMapGrid !== undefined) {
					gridHeightMap = WorkerEffectsVideoEngine.calcHeightMapGrid;
				}

				if (WorkerEffectsVideoEngine.calcHeightMapParticles !== undefined) {
					particlesHeightMap = WorkerEffectsVideoEngine.calcHeightMapParticles;
				}
			}

			if (WorkerEffectsVideoEngine.worldNew === true) {
				WorkerEffectsVideoEngine.worldNew = false;

				// Effects
				effectNode = effects.popStartNode();
				while (effectNode !== undefined) {
					// Return effect to pool if room available
					if (effectsPool.length < effectsPoolSize) {
						effectsPool.pushEndNode(effectNode);
					}

					effectNode = effects.popStartNode();
				}

				// Grid
				gridHeightMap = new Uint32Array(WorkerEffectsVideoEngine.world.grid.sideLength).fill(WorkerEffectsVideoEngine.world.grid.sideLength);
				gridSideLength = WorkerEffectsVideoEngine.world.grid.sideLength;
				gridYLimit = (gridSideLength * 9) / 16;

				particlesHeightMap = new Uint32Array(WorkerEffectsVideoEngine.world.grid.sideLength).fill(WorkerEffectsVideoEngine.world.grid.sideLength);

				world = WorkerEffectsVideoEngine.world;
			}

			if (WorkerEffectsVideoEngine.settingsNew === true) {
				WorkerEffectsVideoEngine.settingsNew = false;
				settingsDebug = WorkerEffectsVideoEngine.settings.debug;
				settingsFPMS = Math.round((1000 / WorkerEffectsVideoEngine.settings.fps) * 1000) / 1000;
				settingsGammaCorrection = WorkerEffectsVideoEngine.settings.gammaCorrection;
				settingsGrayscale = WorkerEffectsVideoEngine.settings.grayscale;
				settingsRenderStyle = WorkerEffectsVideoEngine.settings.renderStyle;
			}

			if (WorkerEffectsVideoEngine.reportNew === true) {
				WorkerEffectsVideoEngine.reportNew = false;
				report = WorkerEffectsVideoEngine.report;
				if (offscreenCanvasHeightPx !== report.canvasHeight || offscreenCanvasWidthPx !== report.canvasWidth) {
					offscreenCanvasHeightPx = report.canvasHeight;
					offscreenCanvasWidthPx = report.canvasWidth;

					// Canvas
					offscreenCanvas.height = offscreenCanvasHeightPx;
					offscreenCanvas.width = offscreenCanvasWidthPx;

					GamingCanvas.renderStyle([offscreenCanvasContext], settingsRenderStyle);

					// Gradient
					offscreenCanvasUniversalGradient = offscreenCanvasContext.createLinearGradient(0, 0, 0, offscreenCanvasHeightPx);
					offscreenCanvasUniversalGradient.addColorStop(0, 'transparent');
					offscreenCanvasUniversalGradient.addColorStop(0.25, 'transparent');
					offscreenCanvasUniversalGradient.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
				}
			}

			if (WorkerEffectsVideoEngine.viewNew === true) {
				WorkerEffectsVideoEngine.viewNew = false;
				// Camera
				gridCamera.decode(WorkerEffectsVideoEngine.view.gridCameraEncoded);

				// Viewport
				gridViewport.decode(WorkerEffectsVideoEngine.view.gridViewportEncoded);
				gridViewportCellSizePx = gridViewport.cellSizePx;
				gridViewportHeightStart = gridViewport.heightStart;
				gridViewportHeightStartEff = Math.max(0, (gridViewportHeightStart - 1) | 0);
				gridViewportHeightStartPx = gridViewport.heightStartPx;
				gridViewportHeightStopEff = Math.min(gridSideLength, (gridViewport.heightStop + 1) | 0);
				gridViewportWidthStart = gridViewport.widthStart;
				gridViewportWidthStartEff = Math.max(0, (gridViewportWidthStart - 1) | 0);
				gridViewportWidthStartPx = gridViewport.widthStartPx;
				gridViewportWidthStopEff = Math.min(gridSideLength * gridSideLength, (gridViewport.widthStop + 1) | 0);
			}

			// Animate
			if (timestampDelta >= settingsFPMS) {
				// More accurately calculate for more stable FPS
				timestampThen = timestampNow - (timestampDelta % settingsFPMS);

				// Start
				statAll.watchStart();
				frameCount++;
				offscreenCanvasContext.clearRect(0, 0, offscreenCanvasWidthPx, offscreenCanvasHeightPx);

				// Effects
				yMax = Math.min(gridYLimit + 1, gridViewportHeightStopEff);
				effectNode = effects.start;
				let count = 0;
				while (effectNode !== undefined) {
					effect = effectNode.data;
					effectNodeNext = effectNode.next;
					effectTimestampDelta = timestampNow - effect.timestamp;

					// Randoms
					effectStateRandom1 = effect.randomSeed1 > 0.5 === true;
					effectStateRandom2 = effect.randomSeed2 > 0.5 === true;

					// Effect
					switch (effect.type) {
						case EffectType.EXPLOSION:
							weaponTypeProperty = weaponTypeProperties[<WeaponType>effect.particleType];
							weaponDetonationAtomizeRadius = weaponTypeProperty.detonationAtomizeRadius;
							weaponDetonationExplosiveRadius = weaponTypeProperty.detonationExplosiveRadius;

							switch (effect.particleType) {
								case WeaponType.ARMOR_PIERCING:
								case WeaponType.BUNKER_BUSTER:
								case WeaponType.DIRT_BOMB:
								case WeaponType.HIGH_EXPLOSIVE:
								case WeaponType.STANDARD:
								default:
									if (effectTimestampDelta > weaponDetonationExplosiveDurationInMs) {
										effects.remove(effectNode);
									} else {
										x = effect.x;
										y = effect.y;

										if (
											x >= gridViewportWidthStartEff - weaponDetonationExplosiveRadius &&
											x <= gridViewportWidthStopEff + weaponDetonationExplosiveRadius &&
											y >= gridViewportHeightStartEff - weaponDetonationExplosiveRadius &&
											y <= yMax + weaponDetonationExplosiveRadius
										) {
											x += 0.5;
											y += 0.5;

											// Explosion
											if (weaponDetonationExplosiveRadius !== 0) {
												calc = effectTimestampDelta / weaponDetonationExplosiveDurationInMs;
												weaponDetonationExplosiveRadius *= calc;
												calc = 1 - calc;

												// Draw: Style
												offscreenCanvasContext.lineWidth = 2;
												offscreenCanvasContext.fillStyle = 'rgba(255,0,0,' + 0.75 * calc + ')';
												offscreenCanvasContext.strokeStyle = 'rgba(128,0,0,' + 0.375 * calc + ')';

												// Draw
												offscreenCanvasContext.beginPath();
												offscreenCanvasContext.arc(x, y, weaponDetonationExplosiveRadius + 1, 0, 2 * Math.PI);
												offscreenCanvasContext.fill();
												offscreenCanvasContext.stroke();

												if (x + weaponDetonationExplosiveRadius > gridSideLength) {
													offscreenCanvasContext.beginPath();
													offscreenCanvasContext.arc(x - gridSideLength, y, weaponDetonationExplosiveRadius + 1, 0, 2 * Math.PI);
													offscreenCanvasContext.fill();
													offscreenCanvasContext.stroke();
												} else if (x - weaponDetonationExplosiveRadius < 0) {
													offscreenCanvasContext.beginPath();
													offscreenCanvasContext.arc(x + gridSideLength, y, weaponDetonationExplosiveRadius + 1, 0, 2 * Math.PI);
													offscreenCanvasContext.fill();
													offscreenCanvasContext.stroke();
												}
											}

											// Atomizer
											if (weaponDetonationAtomizeRadius !== 0 && effectTimestampDelta < weaponDetonationAtomizeDurationInMs) {
												calc = effectTimestampDelta / weaponDetonationAtomizeDurationInMs;
												weaponDetonationAtomizeRadius *= calc;

												// Draw: Style
												offscreenCanvasContext.lineWidth = 2;
												offscreenCanvasContext.fillStyle = 'rgba(255,255,255,' + 0.75 * calc + ')';
												offscreenCanvasContext.strokeStyle = 'rgba(128,128,128,' + 0.375 * calc + ')';

												// Draw
												offscreenCanvasContext.beginPath();
												offscreenCanvasContext.arc(x, y, weaponDetonationAtomizeRadius + 1, 0, 2 * Math.PI);
												offscreenCanvasContext.fill();
												offscreenCanvasContext.stroke();

												if (x + weaponDetonationAtomizeRadius > gridSideLength) {
													offscreenCanvasContext.beginPath();
													offscreenCanvasContext.arc(x - gridSideLength, y, weaponDetonationAtomizeRadius + 1, 0, 2 * Math.PI);
													offscreenCanvasContext.fill();
													offscreenCanvasContext.stroke();
												} else if (x - weaponDetonationAtomizeRadius < 0) {
													offscreenCanvasContext.beginPath();
													offscreenCanvasContext.arc(x + gridSideLength, y, weaponDetonationAtomizeRadius + 1, 0, 2 * Math.PI);
													offscreenCanvasContext.fill();
													offscreenCanvasContext.stroke();
												}
											}
										}
									}
									break;
							}
							break;
						case EffectType.SPLASH:
							if (effectStateRandom1 === true ? effectTimestampDelta > 750 : effectTimestampDelta > 600) {
								effects.remove(effectNode);
							} else {
								x = effect.x;
								y = effect.y;

								if (x >= gridViewportWidthStartEff && x <= gridViewportWidthStopEff && y >= gridViewportHeightStartEff && y <= yMax) {
									// Water color
									switch (effect.particleType) {
										case SolidType.LAVA:
											effectStateTimer = effectTimestampDelta % 500 > 250;
											if ((effectStateRandom1 === true ? effectStateTimer : !effectStateTimer) === true) {
												offscreenCanvasContext.fillStyle = (x % 2) + (y % 2) > 1 ? '#ff6020' : '#ee5010';
											} else {
												offscreenCanvasContext.fillStyle = (x % 2) + (y % 2) > 1 ? '#ff6020' : '#dd4000';
											}
											break;
										case SolidType.WATER:
											effectStateTimer = effectTimestampDelta % 500 > 250;
											if ((effectStateRandom1 === true ? effectStateTimer : !effectStateTimer) === true) {
												offscreenCanvasContext.fillStyle = (x % 2) + (y % 2) > 1 ? '#1050ee' : '#0040dd';
											} else {
												offscreenCanvasContext.fillStyle = (x % 2) + (y % 2) > 1 ? '#1050ee' : '#0030cc';
											}
											break;
										default:
											console.error('EffectsVideo: unexpected splash type "', effect.particleType, '"');
											break;
									}

									offscreenCanvasContext.fillRect(
										(x - gridViewportWidthStartEff) * gridViewportCellSizePx,
										(y - gridViewportHeightStartEff) * gridViewportCellSizePx,
										gridViewportCellSizePx,
										gridViewportCellSizePx,
									);

									// Splash attributes
									if (effect.velocity > 0.8) {
										// console.log("BIG", effect.velocity);
										splashHeight = gridViewportCellSizePx * 5;
										splashOffset = 3;
										splashWidth = 3;
									} else if (effect.velocity > 0.4) {
										// console.log("MED", effect.velocity);
										splashHeight = gridViewportCellSizePx * 3;
										splashOffset = 2;
										splashWidth = 1;
									} else {
										// console.log("SM", effect.velocity);
										splashOffset = 1;
										splashHeight = gridViewportCellSizePx;
										splashWidth = 1;
									}

									// Bubbles / Foam / Spray
									offscreenCanvasContext.fillStyle = '#ffffff';
									for (i = -splashWidth; i <= splashWidth; i++) {
										// if (y > gridHeightMap[x + i]) {
										// 	// Don't splash over grid
										// 	continue;
										// }

										effectStateTimer = effectTimestampDelta % 500 > 250;
										if ((effectStateRandom2 === true ? effectStateTimer : !effectStateTimer) === true) {
											offscreenCanvasContext.globalAlpha = i === 0 ? 0.05 : 0.025;
										} else {
											offscreenCanvasContext.globalAlpha = i === 0 ? 0.075 : 0.05;
										}

										offscreenCanvasContext.fillRect(
											(x - gridViewportWidthStartEff + i) * gridViewportCellSizePx,
											(y - gridViewportHeightStartEff - splashOffset) * gridViewportCellSizePx,
											gridViewportCellSizePx,
											splashHeight,
										);
									}
									offscreenCanvasContext.globalAlpha = 1;
								}
							}
							break;
					}

					// Done
					effectNode = effectNodeNext;
				}

				// Effects: Final highlight
				offscreenCanvasContext.globalAlpha = 1;
				offscreenCanvasContext.globalCompositeOperation = 'source-atop';
				offscreenCanvasContext.fillStyle = offscreenCanvasUniversalGradient;
				offscreenCanvasContext.fillRect(0, 0, offscreenCanvasWidthPx, offscreenCanvasHeightPx);
				offscreenCanvasContext.globalCompositeOperation = 'source-over';

				// Done
				statAll.watchStop();
			}

			// Stats
			if (timestampNow - timestampStats > 999) {
				timestampStats = timestampNow;

				statAllRaw = <Float32Array>statAll.encode();

				// Output
				WorkerEffectsVideoEngine.post(
					[
						{
							cmd: WorkerEffectsVideoBusOutputCmd.STATS,
							data: {
								all: statAllRaw,
								fps: frameCount,
							},
						},
					],
					[statAllRaw.buffer],
				);
				frameCount = 0;
			}
		};

		WorkerEffectsVideoEngine.animationFrameRequest = requestAnimationFrame(go);
	}
}
