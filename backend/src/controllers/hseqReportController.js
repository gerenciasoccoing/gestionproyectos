const asyncHandler = require('../utils/asyncHandler');
const { buildSummary } = require('../services/hseqReportService');

const summary = asyncHandler(async (req, res) => {
  res.json(await buildSummary());
});

module.exports = { summary };
