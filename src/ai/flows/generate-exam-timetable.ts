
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
        const schedulerServiceUrl = 'http://127.0.0.1:5001/schedule';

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
            throw new Error(`The Python scheduling service failed with status ${response.status}: ${errorBody.error || 'Unknown error'}`);
        }

        const result: GenerateExamTimetableOutput = await response.json();
        
        const sanitizedScheduled = result.scheduled_exams?.filter(exam => 
          exam.course_code && exam.date && exam.time && exam.venue_codes && exam.invigilators
        ) || [];
        
        const uniqueUnscheduledMap = new Map<string, string>();
        result.unscheduled_exams?.forEach(exam => {
            if (exam.course_code && exam.reason && !uniqueUnscheduledMap.has(exam.course_code)) {
                uniqueUnscheduledMap.set(exam.course_code, exam.reason);
            }
        });
        const sanitizedUnscheduled = Array.from(uniqueUnscheduledMap, ([course_code, reason]) => ({ course_code, reason }));

        const uniqueConflictsMap = new Map<string, ConflictSchema>();
        result.conflicts?.forEach(conflict => {
            const key = `${conflict.program}-${conflict.date}-${conflict.course_code}`;
            if(!uniqueConflictsMap.has(key)) {
                uniqueConflictsMap.set(key, conflict);
            }
        });
        const sanitizedConflicts = Array.from(uniqueConflictsMap.values());


        const totalCourses = input.courses.length;
        const scheduledCount = sanitizedScheduled.length;
        const unscheduledCount = sanitizedUnscheduled.length;

        const summary_report = `Total courses provided: ${totalCourses}. Successfully scheduled: ${scheduledCount}. Unscheduled: ${unscheduledCount}. ${unscheduledCount > 0 ? `Top reason for unscheduling: ${sanitizedUnscheduled[0]?.reason || 'multiple reasons'}.` : 'All courses were successfully scheduled.'} ${sanitizedConflicts.length ? `Conflicts were reported for ${sanitizedConflicts.length} program(s).`: ''}`.trim();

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
            throw new Error(`The scheduling flow failed unexpectedly: ${error.message}. Please check the server logs for details.`);
        }
        throw new Error("An unknown error occurred during the timetable generation flow.");
    }
  }
);
