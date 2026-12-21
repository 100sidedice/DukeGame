
function getTileIds(value) {
    if (Number.isInteger(value)) return [value];
    if (!value || typeof value !== "object") return [];
    return Object.values(value).flatMap(getTileIds);
}

function getVariants(waterTiles, type) {
    const variants = waterTiles[type];
    if (!variants || typeof variants !== "object") return null;
    return variants.surface && typeof variants.surface === "object"
        ? variants.surface
        : variants;
}

function getWaterType(tileId, waterTiles) {
    for (const type of ["surface", "body"]) {
        const tiles = getVariants(waterTiles, type);
        if (!tiles) continue;

        for (const [variant, id] of Object.entries(tiles)) {
            if (id === tileId) {
                return {
                    type,
                    lava: variant.startsWith("lava")
                };
            }
        }
    }
    return null;
}

export default class WaterManager {
    constructor(world) {
        this.world = world;
    }

    /**
     * Return level-sized water and level-mask grids, plus configured tile IDs.
     */
    getWater(level) {
        const tilemap = this.world.tilemap;
        if (!tilemap || !level) return null;

        const waterLayer = tilemap.layers.water1;
        const blocksLayer = tilemap.layers.blocks;

        if (!waterLayer || !blocksLayer) return null;

        const waterTiles = level.waterTiles;
        const tileIds = waterTiles ? new Set(getTileIds(waterTiles)) : null;
        if (tileIds?.size === 0) return null;

        const { origin, size } = level;

        if (!Array.isArray(origin) || !Array.isArray(size) ||
            !Number.isInteger(origin[0]) || !Number.isInteger(origin[1]) ||
            !Number.isInteger(size[0]) || !Number.isInteger(size[1]) ||
            size[0] <= 0 || size[1] <= 0) {
            throw new Error("Water requires a level with a valid origin and size");
        }

        const offset = this.world.getWorldExtensionOffsets?.(this.world.world) ?? {
            x: 0,
            y: 0
        };

        const layers = ["water1", "water2", "blocks"]
            .map(name => tilemap.layers[name])
            .filter(Boolean);

        for (const layer of layers) {
            if (layer.width !== waterLayer.width ||
                layer.height !== waterLayer.height ||
                layer.tiles.length !== layer.width * layer.height ||
                layer.tiles.length !== waterLayer.tiles.length) {
                throw new Error("Water layers must have matching dimensions and tile counts");
            }
        }

        const mapWidth = waterLayer.width;
        const mapHeight = waterLayer.height;

        const water = Array.from(
            { length: size[1] },
            () => new Array(size[0]).fill(0)
        );

        const mask = Array.from(
            { length: size[1] },
            () => new Array(size[0]).fill(0)
        );

        let containsWater = false;

        for (let y = 0; y < size[1]; y++) {
            for (let x = 0; x < size[0]; x++) {
                const tileX = origin[0] + offset.x + x;
                const tileY = origin[1] + offset.y + y;

                if (tileX < 0 || tileY < 0 ||
                    tileX >= mapWidth || tileY >= mapHeight) {
                    continue;
                }

                const index = tileY * mapWidth + tileX;

                mask[y][x] = blocksLayer.tiles[index] !== 0 ? 1 : 0;

                const tileId = waterLayer.tiles[index];

                if (tileIds ? tileIds.has(tileId) : tileId !== 0) {
                    water[y][x] = 1;
                    containsWater = true;
                }
            }
        }

        if (!containsWater) return null;

        return { water, mask, waterTiles };
    }


    playerInWater(player) {
        const level = this.world.levelData?.[this.world.level];
        const waterData = this.getWater(level);

        if (!waterData) return false;

        const { water, mask } = waterData;

        const playerTileX = Math.floor(player.x);
        const playerTileY = Math.floor(player.y);

        if (playerTileY < 0 || playerTileY >= water.length ||
            playerTileX < 0 || playerTileX >= water[0].length) {
            return false;
        }

        return mask[playerTileY][playerTileX] === 1 &&
            water[playerTileY][playerTileX] === 1;
    }

    update() {
        if (window.debugWater) {
            window.debugWater = false;

            const level = this.world.levelData?.[this.world.level];
            const waterData = this.getWater(level);

            if (!waterData) return;

            console.log("Water grid:", waterData.water);

            const tilemap = this.world.tilemap;
            for (const layerName of this.world.waterLayers) {
                const waterLayer = tilemap.layers[layerName];
    
                // shift all water tiles up by 1y 
                for (let y = 0; y < waterLayer.height; y++) {
                    for (let x = 0; x < waterLayer.width; x++) {
                        const index = y * waterLayer.width + x;
                        const tileId = waterLayer.tiles[index];
                        if (tileId !== 0) {
                            // move tile up by 1
                            const newY = y - 1;
                            if (newY >= 0) {
                                const newIndex = newY * waterLayer.width + x;
                                waterLayer.tiles[newIndex] = tileId;
                                waterLayer.tiles[index] = 0;
                            }
                        }
                    }
                }
            }
            this.world.createWaterRegions(this.world.levelOrigin, this.world.levelSize);
        }
    }
}
