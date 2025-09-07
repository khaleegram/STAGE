
'use server';

/**
 * @fileOverview AI agent for generating an optimized exam timetable by calling a Python scheduling service.
 *
 * - generateExamTimetable - A function that generates an exam timetable.
 * - GenerateExamTimetableInput - The input type for the generateExamTimetable function.
 * - GenerateExamTimetableOutput - The return type for the generateExamTimetable function.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const CourseSchema = z.object({
  id: z.string(),
  course_code: z.string(),
  course_name: z.string(),
  exam_type: z.enum(['CBT', 'Written']),
  offeringPrograms: z.array(z.string()).describe('All programs and levels taking this course.'),
  student_count: z.number().describe('The number of students enrolled in this course.'),
});

const VenueSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  capacity: z.number(),
  venue_type: z.enum(['CBT', 'Written']),
});

const StaffSchema = z.object({
    id: z.string(),
    name: z.string(),
    collegeName: z.string().optional(),
    departmentName: z.string().optional(),
});

const TimeSlotSchema = z.object({
    time: z.string(),
    type: z.enum(['standard', 'overflow']),
});

const DailyTimeSlotsSchema = z.object({
    day: z.string().describe('The date in YYYY-MM-DD format.'),
    slots: z.array(TimeSlotSchema),
});


export const GenerateExamTimetableInputSchema = z.object({
  courses: z.array(CourseSchema).describe('A list of all courses that need to be scheduled.'),
  venues: z.array(VenueSchema).describe('A list of all available venues.'),
  staff: z.array(StaffSchema).describe('A list of all available staff for invigilation.'),
  timeSlots: z.array(DailyTimeSlotsSchema).describe('The available days and time slots for the examination period.'),
  additionalConstraints: z
    .string()
    .optional()
    .describe('Any additional high-level constraints or preferences from the administrator.'),
});
export type GenerateExamTimetableInput = z.infer<typeof GenerateExamTimetableInputSchema>;

const ScheduledExamSchema = z.object({
    course_code: z.string(),
    date: z.string(),
    time: z.string(),
    venue_codes: z.array(z.string()),
    invigilators: z.array(z.string()),
});

const UnscheduledExamSchema = z.object({
    course_code: z.string(),
    reason: z.string(),
});

const ConflictSchema = z.object({
    program: z.string(),
    course_code: z.string(),
    date: z.string(),
    reason: z.string(),
});

const RecommendationsSchema = z.object({
    add_days: z.number().optional().describe('The recommended number of additional days needed.'),
    add_cbt_venues: z.number().optional().describe('The recommended number of additional CBT venues needed.'),
    add_written_venues: z.number().optional().describe('The recommended number of additional written venues needed.'),
    add_invigilators: z.number().optional().describe('The recommended number of additional invigilators needed.'),
    other_suggestions: z.array(z.string()).optional().describe('Other text-based suggestions, like allowing multiple exams per day for specific programs.')
});

export const GenerateExamTimetableOutputSchema = z.object({
  scheduled_exams: z.array(ScheduledExamSchema).describe('The list of successfully scheduled exams.'),
  unscheduled_exams: z.array(UnscheduledExamSchema).describe('A list of exams that could not be scheduled and the reason why.'),
  conflicts: z.array(ConflictSchema).optional().describe('A report of any scheduling conflicts or rule violations that were permitted to schedule all exams.'),
  summary_report: z.string().optional().describe('A natural language summary of the generation process, including key stats and decisions made.'),
  recommendations: RecommendationsSchema.optional().describe('Actionable recommendations if the timetable could not be fully generated.'),
});
export type GenerateExamTimetableOutput = z.infer<typeof GenerateExamTimetableOutputSchema>;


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
