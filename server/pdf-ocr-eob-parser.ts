import OpenAI from "openai";
import type { EraClaimLine, EraParseResult } from "./era-parser";

// Lazy initialization — only create the client when first used.
// This prevents a startup crash when OPENAI_API_KEY is not yet set.
let _openai: OpenAI | null = null;
function getOpenAIClient(): OpenAI {
  if (!_openai) {
    const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error(
        "OpenAI API key is not configured. Set OPENAI_API_KEY or AI_INTEGRATIONS_OPENAI_API_KEY."
      );
    }
    _openai = new OpenAI({
      apiKey,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });
  }
  return _openai;
}

interface OcrClaimLine {
  patientName: string;
  cptCode: string;
  serviceDate: string;
  units: number;
  billedAmount: number;
  allowedAmount: number;
  paidAmount: number;
  adjustmentAmount: number;
  adjustmentReason: string;
}

interface OcrPageResult {
  payerName: string;
  payeeName: string;
  checkNumber: string;
  claims: OcrClaimLine[];
}

const EXTRACTION_PROMPT = `You are an expert healthcare billing data extractor. Analyze this EOB (Explanation of Benefits) / ERA (Electronic Remittance Advice) document image and extract all claim line items.

For each claim line, extract:
- patientName: the patient's name
- cptCode: the CPT/HCPCS procedure code (e.g. 99490, 99457, G0438)
- serviceDate: date of service in MM/DD/YYYY format
- units: number of units (default 1 if not shown)
- billedAmount: the billed/charged amount in dollars (e.g. 62.59)
- allowedAmount: the allowed amount in dollars
- paidAmount: the amount actually paid in dollars
- adjustmentAmount: any adjustment/write-off amount in dollars
- adjustmentReason: reason code or description for adjustment if shown

Also extract from the document header:
- payerName: the insurance company or payer name
- payeeName: the provider/payee name  
- checkNumber: check number, EFT trace number, or payment reference number

Focus ONLY on CPT codes related to chronic care management programs: 99490, 99491, 99437, 99439, 99457, 99458, 99453, 99454, 99091, 99484, 99492, 99493, 99494, 99424, 99425, 99426, 99427, 99473, 99474, 98975, 98976, 98977, 98980, 98981, 99483, 99487, 99489, G0556, G0557, G0558, G0438, G0439, 99495, 99496.

If other CPT codes are present, include them too but prioritize the ones listed above.

Return ONLY valid JSON in this exact format (no markdown, no explanation, no extra text):
{
  "payerName": "string",
  "payeeName": "string", 
  "checkNumber": "string",
  "claims": [
    {
      "patientName": "string",
      "cptCode": "string",
      "serviceDate": "string",
      "units": 1,
      "billedAmount": 0.00,
      "allowedAmount": 0.00,
      "paidAmount": 0.00,
      "adjustmentAmount": 0.00,
      "adjustmentReason": "string"
    }
  ]
}

If no claim data is visible on this page, return: {"payerName":"","payeeName":"","checkNumber":"","claims":[]}`;

async function renderPageToBase64(doc: any, pageNum: number, createCanvas: any): Promise<string | null> {
  try {
    if (pageNum > doc.numPages) return null;
    const page = await doc.getPage(pageNum);
    const scale = 2.0;
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(viewport.width, viewport.height);
    const context = canvas.getContext("2d");
    await page.render({ canvasContext: context as any, viewport }).promise;
    const pngBuffer = canvas.toBuffer("image/png");
    return pngBuffer.toString("base64");
  } catch (err: any) {
    console.error(`[OCR EOB] Error rendering page ${pageNum}:`, err.message);
    return null;
  }
}

function parseJsonResponse(content: string): OcrPageResult {
  const emptyResult: OcrPageResult = { payerName: "", payeeName: "", checkNumber: "", claims: [] };
  if (!content) return emptyResult;

  let jsonStr = content.trim();
  jsonStr = jsonStr.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();

  const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return emptyResult;

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed || typeof parsed !== "object") return emptyResult;
    return {
      payerName: String(parsed.payerName || ""),
      payeeName: String(parsed.payeeName || ""),
      checkNumber: String(parsed.checkNumber || ""),
      claims: Array.isArray(parsed.claims)
        ? parsed.claims.map((c: any) => ({
            patientName: String(c.patientName || ""),
            cptCode: String(c.cptCode || ""),
            serviceDate: String(c.serviceDate || ""),
            units: Number(c.units) || 1,
            billedAmount: Number(c.billedAmount) || 0,
            allowedAmount: Number(c.allowedAmount) || 0,
            paidAmount: Number(c.paidAmount) || 0,
            adjustmentAmount: Number(c.adjustmentAmount) || 0,
            adjustmentReason: String(c.adjustmentReason || ""),
          }))
        : [],
    };
  } catch (e) {
    console.error("[OCR EOB] JSON parse error:", e);
    return emptyResult;
  }
}

async function extractClaimsFromImage(base64Image: string, retries = 2): Promise<OcrPageResult> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await getOpenAIClient().chat.completions.create({
        model: "gpt-4o",
        max_completion_tokens: 4096,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: EXTRACTION_PROMPT },
              {
                type: "image_url",
                image_url: {
                  url: `data:image/png;base64,${base64Image}`,
                  detail: "high",
                },
              },
            ],
          },
        ],
      });

      const content = response.choices[0]?.message?.content?.trim();
      const result = parseJsonResponse(content || "");

      if (result.claims.length > 0 || attempt === retries) {
        return result;
      }
    } catch (err: any) {
      console.error(`[OCR EOB] OpenAI vision error (attempt ${attempt + 1}):`, err.message);
      if (attempt === retries) {
        return { payerName: "", payeeName: "", checkNumber: "", claims: [] };
      }
      await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return { payerName: "", payeeName: "", checkNumber: "", claims: [] };
}

export async function parseEobWithOcr(pdfBuffer: Buffer): Promise<EraParseResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const allClaims: EraClaimLine[] = [];
  let payerName = "";
  let payeeName = "";
  let checkNumber = "";

  try {
    const { createCanvas } = await import("canvas");
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

    const data = new Uint8Array(pdfBuffer);
    const doc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;
    const pageCount = doc.numPages;

    console.log(`[OCR EOB] Processing ${pageCount} pages with OpenAI vision...`);

    if (pageCount > 30) {
      warnings.push(`PDF has ${pageCount} pages. Processing first 30 pages only.`);
    }
    const maxPages = Math.min(pageCount, 30);

    const batchSize = 3;
    for (let batchStart = 1; batchStart <= maxPages; batchStart += batchSize) {
      const batchEnd = Math.min(batchStart + batchSize - 1, maxPages);
      const pagePromises: Promise<{ pageNum: number; base64: string | null }>[] = [];

      for (let p = batchStart; p <= batchEnd; p++) {
        pagePromises.push(
          renderPageToBase64(doc, p, createCanvas).then(base64 => ({ pageNum: p, base64 }))
        );
      }

      const renderedPages = await Promise.all(pagePromises);

      const extractionPromises = renderedPages
        .filter(r => r.base64 !== null)
        .map(async (r) => {
          console.log(`[OCR EOB] Sending page ${r.pageNum} to OpenAI vision...`);
          const result = await extractClaimsFromImage(r.base64!);
          return { pageNum: r.pageNum, result };
        });

      const results = await Promise.all(extractionPromises);

      for (const { pageNum, result } of results) {
        if (result.payerName && !payerName) payerName = result.payerName;
        if (result.payeeName && !payeeName) payeeName = result.payeeName;
        if (result.checkNumber && !checkNumber) checkNumber = result.checkNumber;

        for (const claim of result.claims) {
          if (!claim.cptCode) continue;

          allClaims.push({
            claimId: `OCR-${allClaims.length + 1}`,
            patientName: claim.patientName || "",
            payerClaimId: "",
            serviceDate: claim.serviceDate || "",
            cptCode: claim.cptCode.trim(),
            modifier: "",
            units: claim.units || 1,
            billedCents: Math.round((claim.billedAmount || 0) * 100),
            paidCents: Math.round((claim.paidAmount || 0) * 100),
            allowedCents: Math.round((claim.allowedAmount || 0) * 100),
            adjustmentCents: Math.round((claim.adjustmentAmount || 0) * 100),
            adjustmentReason: claim.adjustmentReason || "",
          });
        }

        console.log(`[OCR EOB] Page ${pageNum}: extracted ${result.claims.length} claim lines`);
      }
    }

    if (allClaims.length === 0) {
      errors.push("No claim line items could be extracted from the PDF pages via OCR. The document may not contain recognizable EOB/ERA claim data.");
    } else {
      warnings.push(`Data extracted from ${Math.min(pageCount, maxPages)} PDF pages using AI-powered OCR (OpenAI vision). Results should be verified for accuracy.`);
    }

    const seen = new Set<string>();
    const dedupedClaims: EraClaimLine[] = [];
    for (const c of allClaims) {
      const key = `${c.cptCode}|${c.serviceDate}|${c.paidCents}|${c.billedCents}`;
      if (!seen.has(key)) {
        seen.add(key);
        dedupedClaims.push(c);
      }
    }

    if (dedupedClaims.length < allClaims.length) {
      warnings.push(`${allClaims.length - dedupedClaims.length} duplicate claim lines removed.`);
    }

    const finalClaims = dedupedClaims;
    const totalPaidCents = finalClaims.reduce((s, c) => s + c.paidCents, 0);
    const totalBilledCents = finalClaims.reduce((s, c) => s + c.billedCents, 0);
    const totalAdjustmentCents = finalClaims.reduce((s, c) => s + c.adjustmentCents, 0);

    console.log(`[OCR EOB] Complete: ${finalClaims.length} claims, $${(totalPaidCents / 100).toFixed(2)} paid`);

    return {
      claims: finalClaims,
      totalClaims: finalClaims.length,
      totalPaidCents,
      totalBilledCents,
      totalAdjustmentCents,
      errors,
      warnings,
      payerName,
      payeeName,
      checkNumber,
    };
  } catch (err: any) {
    console.error("[OCR EOB] Fatal error:", err);
    errors.push(`OCR processing failed: ${err.message}`);
    return {
      claims: [],
      totalClaims: 0,
      totalPaidCents: 0,
      totalBilledCents: 0,
      totalAdjustmentCents: 0,
      errors,
      warnings,
      payerName: "",
      payeeName: "",
      checkNumber: "",
    };
  }
}
