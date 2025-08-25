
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
const RawEntitySchema = z.object({}).passthrough();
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
        if (!raw || typeof raw !== 'object') continue;

        // Basic validation and defaulting
        let type = 'name' in raw && typeof raw.name === 'string' && /^\d{3,4}$/.test(raw.name) ? 'Level' : z.enum(AnalyzedEntitySchema.shape.type.options).safeParse(raw.type).success ? raw.type as AnalyzedEntity['type'] : 'Program';
        
        const entity: AnalyzedEntity = {
            id: 'id' in raw && typeof raw.id === 'string' ? raw.id : uuidv4(),
            type: type,
            name: 'name' in raw && typeof raw.name === 'string' ? raw.name : 'Untitled Entity',
            properties: 'properties' in raw && typeof raw.properties === 'object' && raw.properties !== null ? raw.properties : {},
            parentId: 'parentId' in raw && typeof raw.parentId === 'string' ? raw.parentId : null,
            confidence: 'confidence' in raw && typeof raw.confidence === 'number' ? raw.confidence : 0.5,
            reasoning: 'reasoning' in raw && typeof raw.reasoning === 'string' ? raw.reasoning : 'No reasoning provided by AI.',
            status: z.enum(AnalyzedEntitySchema.shape.status.options).safeParse(raw.status).success ? raw.status as AnalyzedEntity['status'] : 'new',
        };

        // Smart Heuristics for type correction
        if (entity.name.match(/^\d{3,4}( Level)?$/i) || entity.properties?.level) {
            entity.type = 'Level';
        } else if (entity.name.match(/\b(B\.Sc|M\.Sc|Diploma|B\.A)\b/i)) {
            entity.type = 'Program';
        } else if (entity.name.toLowerCase().includes('college of')) {
            entity.type = 'College';
        } else if (entity.name.toLowerCase().includes('department of')) {
            entity.type = 'Department';
        }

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


const entityExtractionPrompt = ai.definePrompt({
  name: 'analyzeAcademicDataEntitiesPrompt',
  input: { schema: AnalyzeAcademicDataInputSchema },
  output: { schema: RawEntityExtractionOutputSchema }, // Use the flexible schema for raw output
  prompt: `You are an expert AI data analyst specializing in academic records for a university. Your task is to analyze the provided document (image, PDF, or text data) and extract all academic entities, structure them, and infer their hierarchical relationships.

**DOCUMENT FOR ANALYSIS:**
{{media url=documentDataUri}}

{{#if instructions}}
**USER-PROVIDED INSTRUCTIONS:**
Pay close attention to these instructions and prioritize them in your analysis:
"{{{instructions}}}"
{{/if}}

**YOUR TASK:**

1.  **Analyze the Document:** Carefully examine the entire document. It could be a table, a list, or a structured text. Use OCR if it's an image or PDF.

2.  **Identify Entities:** Detect every academic entity. The possible types are:
    *   **College**: The highest academic division (e.g., "College of Natural and Applied Sciences").
    *   **Department**: A division within a College (e.g., "Department of Computer Science").
    *   **Program**: A degree program within a Department (e.g., "B.Sc. Software Engineering").
    *   **Level**: An academic year within a Program (e.g., "100 Level", "200 Level").
    *   **Course**: A specific course within a Level (e.g., "CSC 101 - Introduction to Programming").

3.  **Extract Properties:** For each entity, extract all available properties.
    *   The \`name\` is the primary identifier. For Colleges, ensure the name is in ALL CAPS (e.g., "COLLEGE OF NATURAL AND APPLIED SCIENCES").
    *   For Colleges, generate a short, intuitive code by creating an acronym from the meaningful words in the name, EXCLUDING the words "COLLEGE OF". For example, "COLLEGE OF NATURAL AND APPLIED SCIENCES" should produce the code "NAS". Put this in the \`properties.code\` field.
    *   For Courses, ensure the \`course_code\` property is in ALL CAPS (e.g., "CSC101").
    *   Put all other data into the \`properties\` object. For example, a Course might have \`{ course_code: "CSC101", credit_unit: 3 }\`. A Level might have \`{ students_count: 250 }\`.

4.  **Infer Hierarchy:** This is the most critical step. Based on the document's layout, indentation, and context, determine the parent-child relationships.
    *   A Course belongs to a Level.
    *   A Level belongs to a Program.
    *   A Program belongs to a Department.
    *   A Department belongs to a College.
    *   For each entity, set its \`parentId\` to the unique \`id\` of its parent from the SAME analysis. If an entity has no parent (like a College), its \`parentId\` must be \`null\`.

5.  **Generate UUIDs:** Assign a unique v4 UUID to the \`id\` field for EVERY entity you create. This is crucial for establishing the \`parentId\` links.

6.  **Assess Confidence and Reasoning:** For each entity, provide:
    *   \`confidence\`: Your confidence score (0.0 to 1.0) for the extracted data and the inferred parent link.
    *   \`reasoning\`: A short sentence explaining your logic. E.g., "Identified as a Course under '100 Level' due to its format and position in the table."

7.  **Set Initial Status:** For this initial analysis, set the \`status\` of all entities to \`new\`.

**VERY IMPORTANT - OUTPUT FORMAT:**
Your final output MUST be a single JSON object containing only the "entities" array. Follow this template EXACTLY. Ensure ALL fields are present for every entity, even if the value is null.
\`\`\`json
{
  "entities": [
    {
      "id": "...",
      "type": "...",
      "name": "...",
      "properties": { ... },
      "parentId": "...",
      "confidence": 0.9,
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
        // STEP 1: Extract the structured entity data from the document.
        const { output: rawOutput } = await entityExtractionPrompt(input);

        if (!rawOutput || !rawOutput.entities) {
            throw new Error("AI failed to extract any entities from the document.");
        }

        // STEP 2: Sanitize the raw AI output to ensure it's valid.
        const sanitizedEntities = sanitizeEntities(rawOutput.entities);

        if (sanitizedEntities.length === 0) {
            return {
                entities: [],
                summary: 'The AI could not identify any structured academic data in the document. Please check the document or try providing more specific instructions.'
            };
        }
        
        // STEP 3: Generate a summary based on the *sanitized* entities.
        let summaryText = `Successfully extracted ${sanitizedEntities.length} entities.`;
        try {
            const result = await summaryPrompt({ data: sanitizedEntities });
            summaryText = result.text!;
        } catch (summaryError) {
            console.warn("Could not generate AI summary, using default. Error:", summaryError);
        }

        // STEP 4: Combine the results and return.
        return {
            entities: sanitizedEntities,
            summary: summaryText,
        };
    } catch (e: any) {
        console.error("Error in analyzeAcademicDataFlow:", e);
        // Throw a more user-friendly error message
        throw new Error(`AI analysis failed. The AI service may be temporarily unavailable or could not process the document. Please try again later. (Details: ${e.message})`);
    }
  }
);
