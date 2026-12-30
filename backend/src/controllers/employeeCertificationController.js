// Licencias/cursos del trabajador con vencimiento (alturas, CONTE, conducción, etc.) — ver
// models/EmployeeCertification.js. Mismo patrón dual-ruta que el resto de Personal: atiende tanto
// la ruta anidada de proyecto como la global del menú principal.
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { Employee, EmployeeAssignment, EmployeeCertification } = require('../models');
const { relativePath } = require('../middleware/upload');
const { loadScopedEmployee } = require('../utils/employeeProjectAccess');

async function loadEmployee(req) {
  const employee = await loadScopedEmployee({ Employee, EmployeeAssignment }, req);
  if (!employee) throw new ApiError(404, 'Empleado no encontrado');
  return employee;
}

const list = asyncHandler(async (req, res) => {
  const employee = await loadEmployee(req);
  const certifications = await EmployeeCertification.findAll({
    where: { employeeId: employee.id }, order: [['expiryDate', 'ASC']],
  });
  res.json(certifications);
});

const create = asyncHandler(async (req, res) => {
  const employee = await loadEmployee(req);
  const { name, issueDate, expiryDate, notes } = req.body;
  if (!name || !name.trim()) throw new ApiError(400, 'name es obligatorio');
  const certification = await EmployeeCertification.create({
    employeeId: employee.id,
    name: name.trim(),
    issueDate: issueDate || null,
    expiryDate: expiryDate || null,
    notes: notes || null,
    filePath: relativePath(req.file),
  });
  res.status(201).json(certification);
});

const update = asyncHandler(async (req, res) => {
  const employee = await loadEmployee(req);
  const certification = await EmployeeCertification.findOne({ where: { id: req.params.certificationId, employeeId: employee.id } });
  if (!certification) throw new ApiError(404, 'Certificación no encontrada');
  const { name, issueDate, expiryDate, notes } = req.body;
  if (name !== undefined) certification.name = name;
  if (issueDate !== undefined) certification.issueDate = issueDate || null;
  if (expiryDate !== undefined) certification.expiryDate = expiryDate || null;
  if (notes !== undefined) certification.notes = notes;
  if (req.file) certification.filePath = relativePath(req.file);
  await certification.save();
  res.json(certification);
});

const remove = asyncHandler(async (req, res) => {
  const employee = await loadEmployee(req);
  const certification = await EmployeeCertification.findOne({ where: { id: req.params.certificationId, employeeId: employee.id } });
  if (!certification) throw new ApiError(404, 'Certificación no encontrada');
  await certification.destroy();
  res.status(204).send();
});

module.exports = { list, create, update, remove };
