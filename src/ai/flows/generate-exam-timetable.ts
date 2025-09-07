'use server';

/**
 * @fileOverview AI agent for generating an optimized exam timetable using a hybrid rule-based and AI approach.
 *
 * - generateExamTimetable - A function that generates an exam timetable.
 * - GenerateExamTimetableInput - The input type for the generateExamTimetable function.
 * - GenerateExamTimetableOutput - The return type for the generateExamTimetable function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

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


const GenerateExamTimetableInputSchema = z.object({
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

const RecommendationsSchema = z.object({
    add_days: z.number().optional().describe('The recommended number of additional days needed.'),
    add_cbt_venues: z.number().optional().describe('The recommended number of additional CBT venues needed.'),
    add_written_venues: z.number().optional().describe('The recommended number of additional written venues needed.'),
    add_invigilators: z.number().optional().describe('The recommended number of additional invigilators needed.'),
    other_suggestions: z.array(z.string()).optional().describe('Other text-based suggestions, like allowing multiple exams per day for specific programs.')
});

const GenerateExamTimetableOutputSchema = z.object({
  scheduled_exams: z.array(ScheduledExamSchema).describe('The list of successfully scheduled exams.'),
  unscheduled_exams: z.array(UnscheduledExamSchema).describe('A list of exams that could not be scheduled and the reason why.'),
  conflicts: z
    .string()
    .optional()
    .describe('A report of any scheduling conflicts or rule violations that were permitted to schedule all exams.'),
  summary_report: z.string().describe('A natural language summary of the generation process, including key stats and decisions made.'),
  recommendations: RecommendationsSchema.optional().describe('Actionable recommendations if the timetable could not be fully generated.'),
});
export type GenerateExamTimetableOutput = z.infer<typeof GenerateExamTimetableOutputSchema>;

export async function generateExamTimetable(
  input: GenerateExamTimetableInput
): Promise<GenerateExamTimetableOutput> {
  return generateExamTimetableFlow(input);
}

const prompt = ai.definePrompt({
  name: 'generateExamTimetablePrompt',
  input: {schema: GenerateExamTimetableInputSchema},
  output: {schema: GenerateExamTimetableOutputSchema},
  prompt: `You are an AI expert in generating optimized university exam timetables. Your task is to create a schedule based on the provided data and a strict set of rules. Your primary goal is to schedule ALL courses.

  **Core Data:**
  - Courses to Schedule: {{{json courses}}}
  - Available Venues: {{{json venues}}}
  - Available Staff for Invigilation: {{{json staff}}}
  - Available Time Slots: {{{json timeSlots}}}
  - Additional Admin Constraints: {{{additionalConstraints}}}

  **MANDATORY CONSTRAINTS:**

  1.  **Venue Usage**: A venue can be used multiple times per day, but only ONCE per time slot. A venue is uniquely identified by (date, time_slot).
  2.  **Capacity Matching**:
      - For **Written** exams, you MUST assign a single venue whose capacity is greater than or equal to the course's student count.
      - For **CBT** exams, you can combine MULTIPLE CBT venues to meet the student count. The sum of the capacities of the assigned CBT venues must be greater than or equal to the student count.
  3.  **Invigilator Allocation**:
      - For **Written** exams, assign invigilators based on the formula: \`max(2, floor(student_count / 40) + 1)\`.
      - For **CBT** exams, assign exactly 6 invigilators.
      - You must select invigilators from the provided staff list.
  4.  **One-Time Scheduling**: Each course must be scheduled exactly once.
  5.  **Program/Level Collision**: AVOID scheduling more than one exam for the same program/level on the same day. If unavoidable, you may allow it but you MUST report it in the 'conflicts' output field.
  6.  **Invigilator Fatigue**: An invigilator MUST NOT be scheduled for two consecutive (back-to-back) time slots on the same day. There must be at least one time slot gap between their duties.
  7.  **Fairness**: Spread exams out evenly across the available days to avoid clustering for any single program/level.

  **CRITICAL TASK: Analysis and Recommendations**

  - **If you CANNOT schedule all exams**, do not just give up. Your most important task is to analyze the failure and provide actionable recommendations.
  - **Identify the Bottlenecks**: Clearly state WHY the scheduling failed. Was it a lack of venues (specify CBT or Written), a shortage of invigilators, or not enough days/time slots?
  - **Provide Concrete Recommendations**: Populate the 'recommendations' object with specific, numerical advice. For example:
    - If you need more time, set 'recommendations.add_days' to the number of extra days required.
    - If you ran out of CBT centers, set 'recommendations.add_cbt_venues'.
    - If you need more staff, calculate and set 'recommendations.add_invigilators'.
    - If a specific program is causing a bottleneck, suggest a compromise in 'recommendations.other_suggestions', like "Consider allowing 2 exams per day for 'B.Sc. Political Science' to fit all courses."

  **Output Requirements:**

  -   **scheduled_exams**: Populate this array with all the exams you were able to schedule.
  -   **unscheduled_exams**: You MUST ALWAYS provide this array. If a course cannot be scheduled, add it to this list with a clear reason. If all courses are scheduled successfully, return an empty array \`[]\`.
  -   **summary_report**: You MUST provide a summary. This summary MUST include the total number of courses provided in the input, the number successfully scheduled, and the number unscheduled.
  -   **recommendations**: If and only if there are unscheduled exams, you MUST provide this object with actionable advice.

  Generate the timetable now.
`,
});

const generateExamTimetableFlow = ai.defineFlow(
  {
    name: 'generateExamTimetableFlow',
    inputSchema: GenerateExamTimetableInputSchema,
    outputSchema: GenerateExamTimetableOutputSchema,
  },
  async input => {
    const {output} = await prompt(input);
    if (!output) {
      throw new Error('AI failed to produce a valid output.');
    }

    // Data Sanitization: Filter out any incomplete entries from the AI.
    const validatedScheduledExams = output.scheduled_exams?.filter(exam =>
      exam.course_code &&
      exam.date &&
      exam.time &&
      exam.venue_codes &&
      Array.isArray(exam.venue_codes) &&
      exam.invigilators &&
      Array.isArray(exam.invigilators)
    ) || [];
    
    const validatedUnscheduledExams = output.unscheduled_exams?.filter(exam =>
      exam.course_code && exam.reason
    ) || [];


    return {
      ...output,
      scheduled_exams: validatedScheduledExams,
      unscheduled_exams: validatedUnscheduledExams,
    };
  }
);
