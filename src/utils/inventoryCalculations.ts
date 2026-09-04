import { InventoryItem, InventoryMove, InventoryMoveType } from '../types';

export interface MaterialStockSummary {
  materialId: string;
  materialName: string;
  unit: string;
  openingStock: number;
  incomingQty: number;
  outgoingQty: number;
  adjustmentQty: number;
  endingStock: number;
  currentStock: number;
  minimumQuantity: number;
  isLowStock: boolean;
  isNegative: boolean;
  isArchived: boolean;
  item?: InventoryItem;
}

/**
 * Deterministically calculates stock summary for all materials over an optional date range.
 * Formula: Tồn cuối kỳ = Tồn đầu kỳ + Tổng Nhập - Tổng Xuất + Tổng Điều chỉnh
 */
export function calculateStockSummary(
  items: InventoryItem[],
  moves: InventoryMove[],
  startDate?: string,
  endDate?: string
): MaterialStockSummary[] {
  // Map of material ID / normalized name to list of moves
  const movesByMaterial = new Map<string, InventoryMove[]>();

  moves.forEach((move) => {
    const key = move.materialId || move.materialName.trim().toLowerCase();
    if (!movesByMaterial.has(key)) {
      movesByMaterial.set(key, []);
    }
    movesByMaterial.get(key)!.push(move);
  });

  // Track all unique materials (from items list + any uncataloged moves)
  const itemMap = new Map<string, InventoryItem>();
  items.forEach((item) => {
    itemMap.set(item.id, item);
  });

  // Collect all material keys
  const allMaterialKeys = new Set<string>();
  items.forEach((item) => allMaterialKeys.add(item.id));
  moves.forEach((move) => {
    if (move.materialId) {
      allMaterialKeys.add(move.materialId);
    } else if (move.materialName) {
      allMaterialKeys.add(move.materialName.trim().toLowerCase());
    }
  });

  const results: MaterialStockSummary[] = [];

  allMaterialKeys.forEach((key) => {
    const item = itemMap.get(key);
    const materialMoves = movesByMaterial.get(key) || [];

    // Find any moves that match by name if not found by ID
    let movesList = materialMoves;
    if (item && movesList.length === 0) {
      const nameKey = item.name.trim().toLowerCase();
      movesList = movesByMaterial.get(nameKey) || [];
    }

    const materialName = item?.name || (movesList[0]?.materialName ?? 'Vật liệu');
    const unit = item?.unit || (movesList[0]?.unit ?? 'Cái');
    const minimumQuantity = item?.minimumQuantity ?? 0;
    const isArchived = Boolean(item?.isArchived);

    let openingStock = 0;
    let incomingQty = 0;
    let outgoingQty = 0;
    let adjustmentQty = 0;

    let currentStockTotal = 0;

    // Check if there is an explicit 'opening' move in the ledger
    const hasExplicitOpeningMove = movesList.some((m) => m.type === 'opening');
    const baseOpeningFromItem = (!hasExplicitOpeningMove && item) ? item.openingQuantity : 0;

    movesList.forEach((m) => {
      const qty = Number(m.quantity) || 0;
      const mDate = m.date;

      // Overall stock accumulator
      if (m.type === 'opening') {
        currentStockTotal += qty;
      } else if (m.type === 'in') {
        currentStockTotal += qty;
      } else if (m.type === 'out') {
        currentStockTotal -= qty;
      } else if (m.type === 'adjustment') {
        currentStockTotal += qty;
      }

      // Date range partitioning
      if (startDate && mDate < startDate) {
        if (m.type === 'opening' || m.type === 'in') {
          openingStock += qty;
        } else if (m.type === 'out') {
          openingStock -= qty;
        } else if (m.type === 'adjustment') {
          openingStock += qty;
        }
      } else if ((!startDate || mDate >= startDate) && (!endDate || mDate <= endDate)) {
        if (m.type === 'opening') {
          if (!startDate) {
            openingStock += qty;
          } else {
            incomingQty += qty;
          }
        } else if (m.type === 'in') {
          incomingQty += qty;
        } else if (m.type === 'out') {
          outgoingQty += qty;
        } else if (m.type === 'adjustment') {
          adjustmentQty += qty;
        }
      }
    });

    if (baseOpeningFromItem > 0) {
      openingStock += baseOpeningFromItem;
      currentStockTotal += baseOpeningFromItem;
    }

    const endingStock = openingStock + incomingQty - outgoingQty + adjustmentQty;
    const isLowStock = !isArchived && minimumQuantity > 0 && currentStockTotal <= minimumQuantity;
    const isNegative = currentStockTotal < 0;

    results.push({
      materialId: item?.id || key,
      materialName,
      unit,
      openingStock,
      incomingQty,
      outgoingQty,
      adjustmentQty,
      endingStock,
      currentStock: currentStockTotal,
      minimumQuantity,
      isLowStock,
      isNegative,
      isArchived,
      item,
    });
  });

  // Sort by active items first, then by name
  return results.sort((a, b) => {
    if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
    return a.materialName.localeCompare(b.materialName, 'vi-VN');
  });
}

/**
 * Calculates current on-hand stock for a single material ID or name.
 */
export function getCurrentStock(
  materialIdOrName: string,
  items: InventoryItem[],
  moves: InventoryMove[]
): number {
  const summary = calculateStockSummary(items, moves);
  const found = summary.find(
    (s) =>
      s.materialId === materialIdOrName ||
      s.materialName.trim().toLowerCase() === materialIdOrName.trim().toLowerCase()
  );
  return found ? found.currentStock : 0;
}
