
'use server';
/**
 * @fileOverview AI agent for analyzing academic documents to extract and structure data.
 *
 * This flow can process various document formats (like images or PDFs of tables)
 * to identify academic entities (Colleges, Departments, Programs, Levels, Courses),
 * understand their properties, and infer their hierarchical relationships.
 *
 * - analyzeAcademicData - The main function to process a document.
 */

import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { 
    AnalyzeAcademicDataInput,
    AnalyzeAcademicDataOutput,
    AnalyzeAcademicDataInputSchema,
    AnalyzeAcademicDataOutputSchema,
    AnalyzedEntitySchema,
    AnalyzedEntity
} from '@/lib/types/ai-importer';
import { v4 as uuidv4 } from 'uuid';


/**
 * Analyzes an academic document to extract entities and their hierarchy.
 * @param input The document to analyze.
 * @returns A structured list of entities and a summary.
 */
export async function analyzeAcademicData(
  input: AnalyzeAcademicDataInput
): Promise<AnalyzeAcademicDataOutput> {
  return analyzeAcademicDataFlow(input);
}


// Define a flexible schema to accept raw AI output, which might be incomplete.
const RawEntityPropertiesSchema = z.object({
    code: z.string().optional(),
    course_code: z.string().optional(),
    credit_unit: z.number().optional(),
    students_count: z.number().optional(),
    max_level: z.number().optional(),
    exam_type: z.enum(['CBT', 'Written']).optional(),
}).passthrough();


const RawEntitySchema = z.object({
  id: z.string().optional(),
  type: z.string().optional(),
  name: z.string().optional(),
  properties: RawEntityPropertiesSchema.optional(),
  parentId: z.string().optional().nullable(),
  confidence: z.number().optional(),
  reasoning: z.string().optional(),
  status: z.string().optional(),
}).passthrough();

const RawEntityExtractionOutputSchema = z.object({
    entities: z.array(RawEntitySchema).describe('A flat list of all academic entities found in the document.'),
});


/**
 * Takes raw AI output and cleans it, ensuring it conforms to the strict AnalyzedEntitySchema.
 * This function fills in missing fields with safe defaults.
 */
function sanitizeEntities(rawEntities: z.infer<typeof RawEntitySchema>[]): AnalyzedEntity[] {
    if (!rawEntities || !Array.isArray(rawEntities)) {
        return [];
    }

    const sanitized: AnalyzedEntity[] = [];

    for (const raw of rawEntities) {
        if (!raw || typeof raw !== 'object' || !raw.name) continue;

        let type: AnalyzedEntity['type'];
        const inferredType = inferTypeFromName(raw.name);
        if (raw.type && z.enum(AnalyzedEntitySchema.shape.type.options).safeParse(raw.type).success) {
            type = raw.type as AnalyzedEntity['type'];
        } else {
            type = inferredType || 'Program'; // Fallback to Program if inference fails
        }
        
        const entity: AnalyzedEntity = {
            id: typeof raw.id === 'string' && raw.id ? raw.id : uuidv4(),
            type: type,
            name: typeof raw.name === 'string' ? raw.name : 'Untitled Entity',
            properties: typeof raw.properties === 'object' && raw.properties !== null ? raw.properties : {},
            parentId: raw.parentId === 'null' ? null : (typeof raw.parentId === 'string' ? raw.parentId : null),
            confidence: typeof raw.confidence === 'number' ? raw.confidence : 0.5,
            reasoning: typeof raw.reasoning === 'string' ? raw.reasoning : 'No reasoning provided by AI.',
            status: z.enum(AnalyzedEntitySchema.shape.status.options).safeParse(raw.status).success ? raw.status as AnalyzedEntity['status'] : 'new',
        };

        // Final check with Zod to ensure it's valid, otherwise we skip it.
        const parseResult = AnalyzedEntitySchema.safeParse(entity);
        if (parseResult.success) {
            sanitized.push(parseResult.data);
        } else {
             console.warn("Skipping invalid entity after sanitization:", parseResult.error.flatten().fieldErrors);
        }
    }
    return sanitized;
}

function inferTypeFromName(name: string): AnalyzedEntity['type'] | null {
    if (!name) return null;
    const n = name.trim().toLowerCase();
    if (n.startsWith('college of') || /^[A-Z\s&]+$/.test(name)) return 'College';
    if (n.startsWith('department of')) return 'Department';
    if (n.match(/\b(b\.sc|m\.sc|diploma|b\.a|b\.eng|d\.pt|b\.n\.sc)\b/i)) return 'Program';
    if (n.match(/^\d{3,4}(\slevel)?$/i)) return 'Level';
    if (n.match(/^[a-z]{3}\s?\d{3}$/i)) return 'Course';
    return null;
}

// Preprocessing Step 2: Tag Lines
function detectLineType(line: string) {
    if (/^College of/i.test(line)) return 'College';
    if (/^Department of/i.test(line)) return 'Department';
    if (/\b(B\.Sc|B\.A|B\.N\.Sc|B\.Rad|D\.Pt|Bachelor of)\b/i.test(line)) return 'Program';
    if (/^\d{3,4}\s*Level/i.test(line)) return 'Level';
    return 'Other';
}

// Preprocessing Step 3: Rebuild a structured text block
function buildStructuredText(lines: string[]) {
    let structuredText = '';
    let currentCollege = '';
    let currentDepartment = '';
    let currentProgram = '';

    for (const line of lines) {
        const type = detectLineType(line);

        switch (type) {
            case 'College':
                currentCollege = line;
                structuredText += `COLLEGE: ${line}\n`;
                break;
            case 'Department':
                currentDepartment = line;
                structuredText += `  DEPARTMENT: ${line}\n`;
                break;
            case 'Program':
                currentProgram = line;
                structuredText += `    PROGRAM: ${line}\n`;
                break;
            case 'Level':
                structuredText += `      LEVEL: ${line}\n`;
                break;
            case 'Other':
                // We can decide to ignore 'Other' or handle it differently. For now, we'll ignore it to keep the input clean.
                break;
        }
    }
    return structuredText;
}


const entityExtractionPrompt = ai.definePrompt({
  name: 'analyzeAcademicDataEntitiesPrompt',
  input: { schema: z.object({
    documentDataUri: z.string(),
    instructions: z.string().optional(),
    text: z.string(),
  }) },
  output: { schema: RawEntityExtractionOutputSchema }, // Use the flexible schema for raw output
  prompt: `You are an expert AI data analyst specializing in academic records for a university. Your task is to analyze the provided STRUCTURED TEXT and extract all academic entities.

**STRUCTURED DOCUMENT TEXT FOR ANALYSIS:**
{{{text}}}

{{#if instructions}}
**USER-PROVIDED INSTRUCTIONS:**
Pay close attention to these instructions and prioritize them in your analysis:
"{{{instructions}}}"
{{/if}}

**YOUR TASK:**

1.  **Analyze the Structured Text:** The text has been pre-processed into a clear hierarchy.

2.  **Identify Entities:** Based on the labels (COLLEGE, DEPARTMENT, PROGRAM, LEVEL), detect every academic entity.

3.  **Extract Properties:** For each entity, extract all available properties.
    *   The \`name\` is the primary identifier (the text after the label).
    *   For **Colleges**, ensure the \`name\` is in ALL CAPS. Also, generate a short, intuitive code by creating an acronym from the meaningful words in the name, EXCLUDING "COLLEGE OF". For example, "COLLEGE OF NATURAL AND APPLIED SCIENCES" should produce the code "NAS". Put this in the \`properties.code\` field.
    *   For **Levels**, parse the student count. For a line like "100 Level – 109", the \`name\` is "100 Level" and the \`properties.students_count\` is \`109\`.

4.  **Infer Hierarchy:** This is the most critical step. Use the indentation and labels from the structured text to determine the parent-child relationships.
    *   A Level's parent is the PROGRAM it is listed under.
    *   A Program's parent is the DEPARTMENT it is listed under.
    *   A Department's parent is the COLLEGE it is listed under.
    *   For each entity, set its \`parentId\` to the unique \`id\` of its parent from the SAME analysis. If an entity has no parent (like a College), its \`parentId\` must be \`null\`.

5.  **Generate UUIDs:** Assign a unique v4 UUID to the \`id\` field for EVERY entity you create. This is crucial for establishing the \`parentId\` links.

6.  **Assess Confidence and Reasoning:** For each entity, provide:
    *   \`confidence\`: Your confidence score (0.9 to 1.0, since the text is pre-structured).
    *   \`reasoning\`: A short sentence explaining your logic. E.g., "Identified as a Program under 'Department of Computer and Info Tech' due to its label and position."

7.  **Set Initial Status:** Set the \`status\` of all entities to \`new\`.

**VERY IMPORTANT - OUTPUT FORMAT:**
Your final output MUST be a single JSON object containing only the "entities" array. Follow this template EXACTLY.
\`\`\`json
{
  "entities": [
    {
      "id": "...",
      "type": "...",
      "name": "...",
      "properties": { ... },
      "parentId": null,
      "confidence": 0.95,
      "reasoning": "...",
      "status": "new"
    }
  ]
}
\`\`\`
`,
});

const summaryPrompt = ai.definePrompt({
    name: 'summarizeAcademicDataPrompt',
    input: { schema: z.object({ data: z.array(AnalyzedEntitySchema) }) },
    prompt: `Based on this extracted JSON data of academic entities, write a brief, one or two-sentence high-level summary of what was found. Mention the primary types of entities discovered (e.g., Colleges, Programs, Courses) and the total count.

    **Extracted Data:**
    {{{json data}}}
    
    **Example Summary:**
    "The document analysis extracted 5 colleges, 22 departments, and 150 courses, outlining a comprehensive academic structure."

    **Your Summary:**
    `
})

const analyzeAcademicDataFlow = ai.defineFlow(
  {
    name: 'analyzeAcademicDataFlow',
    inputSchema: AnalyzeAcademicDataInputSchema,
    outputSchema: AnalyzeAcademicDataOutputSchema,
  },
  async (input) => {
    try {
        const buffer = Buffer.from(input.documentDataUri.split(',')[1], 'base64');
        let plainText = '';

        if (input.documentDataUri.startsWith('data:application/pdf')) {
             try {
                // Dynamically import pdf-parse ONLY when needed.
                const pdf = (await import('pdf-parse')).default;
                const pdfData = await pdf(buffer);
                plainText = pdfData.text;
             } catch (pdfError) {
                console.error("Error parsing PDF:", pdfError);
                throw new Error("Failed to parse the PDF document.");
             }
        } else {
             // For images, we will rely on the model's multimodal capabilities
        }

        if (!plainText && input.documentDataUri.startsWith('data:application/pdf')) {
             return {
                entities: [],
                summary: 'The PDF document appears to be empty or could not be read. Please try a different file.'
            };
        }
        
        // ** PREPROCESSING PIPELINE **
        // Step 1: Split Lines
        const lines = plainText.split('\n').map(l => l.trim()).filter(Boolean);
        // Step 2 & 3: Tag lines and rebuild a structured text block
        const structuredText = buildStructuredText(lines);

        // STEP 4: Feed structured text to the AI
        const { output: rawOutput } = await entityExtractionPrompt({
            ...input,
            text: structuredText, // Use the new structured text
        });

        if (!rawOutput || !rawOutput.entities || rawOutput.entities.length === 0) {
            console.warn("AI returned no entities. Raw output:", JSON.stringify(rawOutput));
             return {
                entities: [],
                summary: 'The AI could not identify any structured academic data in the document. Please check the document or try providing more specific instructions.'
            };
        }

        const sanitizedEntities = sanitizeEntities(rawOutput.entities);
        
        let summaryText = `Successfully extracted ${sanitizedEntities.length} entities.`;
        try {
            const result = await summaryPrompt({ data: sanitizedEntities });
            summaryText = result.text!;
        } catch (summaryError) {
            console.warn("Could not generate AI summary, using default. Error:", summaryError);
        }

        return {
            entities: sanitizedEntities,
            summary: summaryText,
        };
    } catch (e: any) {
        console.error("Error in analyzeAcademicDataFlow:", e);
        throw new Error(`AI analysis failed. The AI service may be temporarily unavailable or could not process the document. Please try again later. (Details: ${e.message})`);
    }
  }
);
