const masterDataService = require("../services/master-data-service");
const { recordAuditEvent } = require("../services/audit-log-service");
const {
  validateActiveFlag,
  validateCatalogName,
  validateCatalogType,
  validateCombination,
  validateRecordId
} = require("../validators/master-data-validator");

async function listMasterData(req, res, next) {
  try {
    res.json(await masterDataService.listMasterData());
  } catch (error) {
    next(error);
  }
}

async function listOperatorOptions(req, res, next) {
  try {
    res.json({ combinations: await masterDataService.listOperatorOptions() });
  } catch (error) {
    next(error);
  }
}

async function createCatalogItem(req, res, next) {
  try {
    const name = validateCatalogName(req.params.type, req.body && req.body.name);
    const item = await masterDataService.createCatalogItem(req.params.type, name);
    await recordAuditEvent({
      actor: req.user,
      action: "master_data.created",
      entityType: req.params.type,
      entityId: item.id,
      details: { name: item.name }
    });
    res.status(201).json({ item: item });
  } catch (error) {
    next(error);
  }
}

async function setCatalogItemActive(req, res, next) {
  try {
    validateCatalogType(req.params.type);
    const id = validateRecordId(req.params.id);
    const isActive = validateActiveFlag(req.body && req.body.isActive);
    const item = await masterDataService.setCatalogItemActive(req.params.type, id, isActive);
    if (!item) return res.status(404).json({ error: "Master data tidak ditemukan." });
    await recordAuditEvent({
      actor: req.user,
      action: isActive ? "master_data.activated" : "master_data.deactivated",
      entityType: req.params.type,
      entityId: item.id,
      details: { name: item.name, isActive: item.isActive }
    });
    return res.json({ item: item });
  } catch (error) {
    next(error);
  }
}

async function createCombination(req, res, next) {
  try {
    const input = validateCombination(req.body);
    const combination = await masterDataService.createCombination(input);
    await recordAuditEvent({
      actor: req.user,
      action: "master_data.combination_created",
      entityType: "machine_line_part_combination",
      entityId: combination.id,
      details: {
        machineId: combination.machineId,
        lineId: combination.lineId,
        partId: combination.partId
      }
    });
    res.status(201).json({ combination: combination });
  } catch (error) {
    next(error);
  }
}

async function setCombinationActive(req, res, next) {
  try {
    const id = validateRecordId(req.params.id);
    const isActive = validateActiveFlag(req.body && req.body.isActive);
    const combination = await masterDataService.setCombinationActive(id, isActive);
    if (!combination) return res.status(404).json({ error: "Kombinasi tidak ditemukan." });
    await recordAuditEvent({
      actor: req.user,
      action: isActive ? "master_data.combination_activated" : "master_data.combination_deactivated",
      entityType: "machine_line_part_combination",
      entityId: combination.id,
      details: { isActive: combination.isActive }
    });
    return res.json({ combination: combination });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createCatalogItem,
  createCombination,
  listMasterData,
  listOperatorOptions,
  setCatalogItemActive,
  setCombinationActive
};
