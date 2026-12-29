const QRCode = require("qrcode");
const masterDataService = require("../services/master-data-service");
const { validateQrBaseUrl, validateRecordId } = require("../validators/master-data-validator");

function filenamePart(value) {
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "data";
}

async function renderOperatorQr(req, res, next) {
  try {
    const combinationId = validateRecordId(req.params.id);
    const baseUrl = validateQrBaseUrl(req.query.baseUrl);
    const combination = await masterDataService.getActiveCombinationForQr(combinationId);
    if (!combination) {
      return res.status(404).json({ error: "Kombinasi aktif tidak ditemukan." });
    }

    const operatorUrl = new URL("/pages/operator.html", baseUrl);
    operatorUrl.searchParams.set("machine", combination.machine);
    operatorUrl.searchParams.set("line", combination.line);
    const image = await QRCode.toBuffer(operatorUrl.toString(), {
      type: "png",
      width: 320,
      margin: 2,
      errorCorrectionLevel: "M"
    });
    const filename = "operator-" + filenamePart(combination.machine) +
      "-" + filenamePart(combination.line) + ".png";

    res
      .status(200)
      .type("png")
      .set("Cache-Control", "private, no-store")
      .set("Content-Disposition", (req.query.download === "1" ? "attachment" : "inline") +
        '; filename="' + filename + '"')
      .send(image);
  } catch (error) {
    next(error);
  }
}

module.exports = { renderOperatorQr };
