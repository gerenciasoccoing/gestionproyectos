// Codificación de plantillas HSEQ: [PREFIJO]-[TIPO]-[consecutivo de 3 dígitos] (ver la
// especificación, sección 2.2). PREFIJO se configura por empresa (Company.hseqCodePrefix, por
// defecto "SST"); TIPO es FT/DOC/PR; el consecutivo es un contador atómico POR (empresa, tipo) —
// reutiliza VoucherCounter/numberingService.js (mismo mecanismo ya usado para expenseNumber,
// incomeNumber y el código de Material) en vez de inventar otro contador: "no reutiliza el
// consecutivo de una plantilla eliminada" es exactamente la garantía que ya da ese contador atómico
// (nunca vuelve a bajar, nunca se resetea al borrar una fila).
const { Op } = require('sequelize');
const { Company, HseqTemplate } = require('../models');
const { nextHseqTemplateNumber } = require('./numberingService');
const { getCurrentCompanyId, getCurrentTransaction } = require('../utils/tenantContext');
const ApiError = require('../utils/ApiError');

const TIPO_TO_CODE_SEGMENT = { ft: 'FT', doc: 'DOC', pr: 'PR' };

// Nuevo código para una plantilla que se está creando — nunca se usa para una ya existente (ver
// assertCodeAvailable, que es lo que valida una edición manual del código). nextHseqTemplateNumber
// hace una consulta SQL cruda (UPSERT en VoucherCounters) fuera del alcance de
// applyTenantScoping.js — si no se le pasa ya una transacción explícita, hay que pasarle la
// AMBIENTE (la que runWithCompany/el middleware ya abrió, con el GUC de RLS seteado) a mano, o la
// política de Postgres rechaza el INSERT (visto dos veces ya esta sesión con VoucherCounters).
async function assignNewCode(codeTipo, transaction) {
  const tx = transaction || getCurrentTransaction();
  const companyId = getCurrentCompanyId();
  const company = await Company.findByPk(companyId, { transaction: tx });
  const prefix = company?.hseqCodePrefix || 'SST';
  const value = await nextHseqTemplateNumber(codeTipo, tx);
  return `${prefix}-${TIPO_TO_CODE_SEGMENT[codeTipo]}-${String(value).padStart(3, '0')}`;
}

// "El código es único dentro de cada empresa. El sistema no permite repetirlo" — usado tanto al
// crear (código autogenerado, nunca debería chocar, pero valida igual por si el prefijo de la
// empresa cambió entre medio) como al editar a mano (ver la especificación: "El Administrador
// puede editar el código... el sistema valida que no esté repetido").
async function assertCodeAvailable(code, excludeTemplateId) {
  const where = { code };
  if (excludeTemplateId) where.id = { [Op.ne]: excludeTemplateId };
  const existing = await HseqTemplate.findOne({ where });
  if (existing) throw new ApiError(409, `Ya existe una plantilla con el código ${code} (${existing.name}).`);
}

module.exports = { assignNewCode, assertCodeAvailable };
