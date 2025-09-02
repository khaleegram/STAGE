# Al-Qalam Scheduler

Al-Qalam Scheduler is a comprehensive, AI-powered academic timetabling application designed to streamline the complex process of exam scheduling for universities. Built with a modern technology stack, it provides administrators with robust tools for data management, AI-driven data importation, and intelligent timetable generation.

## Key Features

*   **AI Smart Importer**: Upload academic records as PDFs or images, and the AI will automatically parse, structure, and import the data, identifying colleges, departments, programs, and their relationships.
*   **Intelligent Timetable Generation**: Leveraging the power of Google's Gemini models via Genkit, the application can generate optimized exam timetables based on a vast array of constraints, including course dependencies, student enrollment, staff availability, and venue capacities.
*   **Comprehensive Data Management**: A full suite of tools for creating and managing the core academic structure of the university, including:
    *   Sessions & Semesters
    *   Colleges
    *   Departments
    *   Programs & Academic Levels
    *   Courses (including combined courses for multiple programs)
    *   Staff & Invigilators
    *   Venues & Exam Centers
*   **Interactive Dashboard**: At-a-glance overview of key statistics like student population, total programs, and recently generated timetables, complete with data visualizations.
*   **Secure Authentication**: User management is handled through Firebase Authentication, providing a secure and reliable login system.

## Technology Stack

*   **Framework**: Next.js (with App Router)
*   **Language**: TypeScript
*   **Generative AI**: Google AI (via Genkit)
*   **Backend & Database**: Firebase (Firestore, Authentication)
*   **UI**: React, ShadCN UI Components, Tailwind CSS
*   **Deployment**: Firebase App Hosting