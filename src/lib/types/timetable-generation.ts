import { z } from 'zod';
import type { DateRange } from 'react-day-picker';
import { Course, Staff, Venue } from '@/lib/types';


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

export const ConflictSchema = z.object({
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


// For saving timetable to DB
export const SaveTimetableInputSchema = z.object({
  name: z.string().min(1, 'Timetable name is required.'),
  scheduled_exams: z.array(z.any()),
  unscheduled_exams: z.array(z.any()),
  conflicts: z.array(ConflictSchema).optional(),
  summary_report: z.string().optional(),
  recommendations: RecommendationsSchema.optional(),
});

export type SaveTimetableInput = z.infer<typeof SaveTimetableInputSchema>;


// For storing data snapshot in DB
export interface GenerationData {
    id: string; // The snapshot ID
    courses: (Course & { offeringPrograms: string[] })[];
    staff: Staff[];
    venues: Venue[];
    dateRange?: DateRange;
    additionalConstraints?: string;
    compiledAt?: {
        seconds: number;
        nanoseconds: number;
    };
}
