
'use server';

/**
 * @fileOverview AI agent for generating an optimized exam timetable by calling a Python scheduling service.
 *
 * - generateExamTimetable - A function that generates an exam timetable.
 */

import { ai } from '@/ai/genkit';
import { GenerateExamTimetableInput, GenerateExamTimetableOutput, GenerateExamTimetableInputSchema, GenerateExamTimetableOutputSchema, ConflictSchema } from '@/lib/types/timetable-generation';


export async function generateExamTimetable(
  input: GenerateExamTimetableInput
): Promise<GenerateExamTimetableOutput> {
  return await generateExamTimetableFlow(input);
}

const generateExamTimetableFlow = ai.defineFlow(
  {
    name: 'generateExamTimetableFlow',
    inputSchema: GenerateExamTimetableInputSchema,
    outputSchema: GenerateExamTimetableOutputSchema,
  },
  async (input) => {
    try {
        // The URL for the Python scheduling service
        const schedulerServiceUrl = 'http://127.0.0.1:8000/schedule';

        const response = await fetch(schedulerServiceUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(input),
        });

        if (!response.ok) {
            const errorBody = await response.json();
            console.error("[CRITICAL] Python scheduler service returned an error:", errorBody);
            throw new Error(`The Python scheduling service failed with status ${response.status}: ${errorBody.detail || 'Unknown error'}`);
        }

        const result: GenerateExamTimetableOutput = await response.json();
        
        // The Python service is expected to return the data in the correct format.
        // We can still do some light sanitization or validation here if needed.
        const sanitizedScheduled = result.scheduled_exams?.filter(exam => 
          exam.course_code && exam.date && exam.time
        ) || [];
        
        const sanitizedUnscheduled = result.unscheduled_exams || [];

        const sanitizedConflicts = result.conflicts || [];

        const totalCourses = input.courses.length;
        const scheduledCount = sanitizedScheduled.length;
        const unscheduledCount = sanitizedUnscheduled.length;

        const summary_report = result.summary_report || `Total courses provided: ${totalCourses}. Successfully scheduled: ${scheduledCount}. Unscheduled: ${unscheduledCount}.`;

        return {
          scheduled_exams: sanitizedScheduled,
          unscheduled_exams: sanitizedUnscheduled,
          conflicts: sanitizedConflicts,
          summary_report,
          recommendations: result.recommendations
        };
    } catch (error) {
        console.error("[CRITICAL] Timetable generation flow failed:", error);
         if (error instanceof Error) {
            // Check for connection errors specifically
            if (error.message.includes('fetch failed')) {
                 throw new Error('Could not connect to the Python scheduling service. Please ensure it is running on your local machine.');
            }
            throw new Error(`The scheduling flow failed unexpectedly: ${error.message}. Please check the server logs for details.`);
        }
        throw new Error("An unknown error occurred during the timetable generation flow.");
    }
  }
);
