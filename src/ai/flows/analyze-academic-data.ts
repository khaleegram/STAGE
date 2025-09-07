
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
  type: z.string().optional(),
  name: z.string().optional(),
  properties: RawEntityPropertiesSchema.optional(),
}).passthrough();

const RawEntityExtractionOutputSchema = z.object({
    entities: z.array(RawEntitySchema).describe('A flat list of all academic entities found in the document, in the order they appear.'),
});


/**
 * Takes a flat list of raw entities from the AI and links them hierarchically.
 * It generates UUIDs and assigns parentIds based on the document's order.
 */
function linkAndSanitizeEntities(rawEntities: z.infer<typeof RawEntitySchema>[]): AnalyzedEntity[] {
    if (!rawEntities || !Array.isArray(rawEntities)) {
        return [];
    }
    
    const finalEntities: AnalyzedEntity[] = [];
    let currentCollegeId: string | null = null;
    let currentDepartmentId: string | null = null;
    let currentProgramId: string | null = null;

    for (const raw of rawEntities) {
         if (!raw || typeof raw !== 'object' || !raw.name || !raw.type) continue;
        
        const id = uuidv4();
        let parentId: string | null = null;
        let entityType: AnalyzedEntity['type'];

        // Validate and assign type
        const parseTypeResult = z.enum(AnalyzedEntitySchema.shape.type.options).safeParse(raw.type);
        if (!parseTypeResult.success) {
            console.warn(`Skipping entity with unknown type: ${raw.type}`);
            continue;
        }
        entityType = parseTypeResult.data;

        // Deterministic linking based on order
        switch (entityType) {
            case 'College':
                currentCollegeId = id;
                currentDepartmentId = null; // Reset sub-hierarchies
                currentProgramId = null;
                break;
            case 'Department':
                parentId = currentCollegeId;
                currentDepartmentId = id;
                currentProgramId = null; // Reset sub-hierarchy
                break;
            case 'Program':
                parentId = currentDepartmentId;
                currentProgramId = id;
                break;
            case 'Level':
                parentId = currentProgramId;
                break;
            case 'Course':
                 parentId = currentProgramId; // Or should it be level? For now, program.
                break;
        }

        const entity: AnalyzedEntity = {
            id,
            parentId,
            type: entityType,
            name: raw.name || 'Untitled Entity',
            properties: raw.properties || {},
            confidence: 0.95, // Since this is now mostly deterministic, we can hardcode a high confidence
            reasoning: `Extracted as ${entityType} and linked to parent based on document order.`,
            status: 'new',
        };
        
        // Final check with Zod to ensure it's valid
        const parseResult = AnalyzedEntitySchema.safeParse(entity);
        if (parseResult.success) {
            finalEntities.push(parseResult.data);
        } else {
             console.warn("Skipping invalid entity after linking/sanitization:", parseResult.error.flatten().fieldErrors);
        }
    }
    return finalEntities;
}


// Preprocessing Step 2: Tag Lines
function detectLineType(line: string) {
    if (/^College of/i.test(line)) return 'College';
    if (/^Department of/i.test(line)) return 'Department';
    if (/\b(B\.Sc|B\.A|B\.N\.Sc|B\.Rad|D\.Pt|Bachelor of|B\.(Ed)|B\.A\.\(Ed\))\b/i.test(line)) return 'Program';
    if (/^\d{3,4}\s*Level/i.test(line)) return 'Level';
    return 'Other';
}

// Preprocessing Step 3: Rebuild a structured text block
function buildStructuredText(lines: string[]) {
    let structuredText = '';
    let currentCollege = '';
    let currentDept = '';
    let currentProgram = '';

    for (const line of lines) {
        const type = detectLineType(line);
        
        switch(type) {
            case 'College':
                currentCollege = line;
                structuredText += `${line}\n`;
                break;
            case 'Department':
                currentDept = line;
                structuredText += `  ${line}\n`;
                break;
            case 'Program':
                currentProgram = line;
                structuredText += `    ${line}\n`;
                break;
            case 'Level':
                 structuredText += `      ${line}\n`;
                 break;
            default:
                // We can decide to ignore 'Other' lines for a cleaner input to the AI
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
  prompt: `You are an expert AI data analyst specializing in academic records for a university. Your task is to analyze the provided STRUCTURED TEXT and extract all academic entities into a flat list, in the exact order they appear.

**STRUCTURED DOCUMENT TEXT FOR ANALYSIS:**
\`\`\`
{{{text}}}
\`\`\`

{{#if instructions}}
**USER-PROVIDED INSTRUCTIONS:**
Pay close attention to these instructions and prioritize them in your analysis:
"{{{instructions}}}"
{{/if}}

**YOUR TASK:**

1.  **Analyze the Structured Text:** The text has been pre-processed to roughly identify different academic entities.
2.  **Identify Entities:** Based on the text, detect every academic entity (College, Department, Program, Level).
3.  **Extract Properties:** For each entity, extract all available properties.
    *   The \`name\` is the primary identifier.
    *   For a line like "100 Level – 109", the entity type is "Level", the \`name\` is "100 Level", and you must extract \`properties.students_count\` as the number \`109\`.
    *   If a level has no students listed (e.g., "B.Sc. Statistics"), do not include the \`students_count\` property.
4.  **Do NOT generate IDs or parentIds**. Simply return the flat list of entities as you find them in the provided text.

**VERY IMPORTANT - OUTPUT FORMAT:**
Your final output MUST be a single JSON object containing only the "entities" array. Follow this template EXACTLY.
\`\`\`json
{
  "entities": [
    {
      "type": "College",
      "name": "College of Computing",
      "properties": {}
    },
    {
      "type": "Department",
      "name": "Department of Computer and Info Tech",
      "properties": {}
    },
    {
      "type": "Program",
      "name": "B.Sc. Computer Science",
      "properties": {}
    },
    {
      "type": "Level",
      "name": "100 Level",
      "properties": {
        "students_count": 109
      }
    }
  ]
}
\`\`\`
`,
});

const summaryPrompt = ai.definePrompt({
    name: 'summarizeAcademicDataPrompt',
    input: { schema: z.object({ text: z.string() }) },
    prompt: `Based on the following text extracted from a document, write a brief, one or two-sentence high-level summary of what was found. Mention the primary types of entities you see (e.g., Colleges, Programs, student counts).

    **Extracted Text:**
    {{{text}}}
    
    **Example Summary:**
    "The document analysis extracted several colleges, departments, and programs, along with student enrollment figures for each academic level."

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
        
        // STEP 4: Feed structured text to the AI for pure parsing
        const { output: rawOutput } = await entityExtractionPrompt({
            ...input,
            text: structuredText,
        });
        
        if (!rawOutput || !rawOutput.entities || rawOutput.entities.length === 0) {
            console.warn("AI returned no entities from the parsing stage. Raw output:", JSON.stringify(rawOutput));
             return {
                entities: [],
                summary: 'The AI could not identify any structured academic data in the document. Please check the document or try providing more specific instructions.'
            };
        }

        // STEP 5: Link and sanitize entities using deterministic code
        const linkedEntities = linkAndSanitizeEntities(rawOutput.entities);
        
        let summaryText = `Successfully extracted ${linkedEntities.length} entities.`;
        // Generate summary from the original text for more context.
        if (plainText) {
            try {
                const result = await summaryPrompt({ text: plainText.substring(0, 2000) }); // Limit summary text length
                summaryText = result.text!;
            } catch (summaryError) {
                console.warn("Could not generate AI summary, using default. Error:", summaryError);
            }
        } else if (linkedEntities.length === 0) {
            summaryText = "No academic entities were found in the provided data."
        }


        return {
            entities: linkedEntities,
            summary: summaryText,
        };
    } catch (e: any) {
        console.error("Error in analyzeAcademicDataFlow:", e);
        throw new Error(`AI analysis failed. The AI service may be temporarily unavailable or could not process the document. Please try again later. (Details: ${e.message})`);
    }
  }
);
