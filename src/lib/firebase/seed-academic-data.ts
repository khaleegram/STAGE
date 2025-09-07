
import { config } from 'dotenv';
config();

import { db } from '../firebase-admin';
import { CollectionReference, WriteBatch } from 'firebase-admin/firestore';

// Hardcoded data from the user's document
const data = `
College of Computing
Department of Computer and Information Technology
B.Sc. Computer Science
100 Level – 109
200 Level – 171
300 Level – 320
400 Level – 317
B.Sc. Information Technology
100 Level – 11
200 Level – 6
Department of Software Engineering and Cyber Security
B.Sc. Software Engineering
100 Level – 74
200 Level – 112
300 Level – 178
400 Level – 184
B.Sc. Cyber Security
100 Level – 77
200 Level – 67
College of Natural and Applied Sciences
Department of Mathematics and Statistics
B.Sc. Mathematics
200 Level – 2
300 Level – 5
400 Level – 5
B.Sc. Statistics
Department of Physics
B.Sc. Physics
300 Level – 5
400 Level – 9
Department of Chemistry
B.Sc. Chemistry
100 Level – 6
200 Level – 8
300 Level – 11
400 Level – 23
Department of Biology
B.Sc. Biology
100 Level – 13
200 Level – 31
300 Level – 45
400 Level – 56
Department of Microbiology
B.Sc. Microbiology
100 Level – 24
200 Level – 74
300 Level – 128
400 Level – 100
Department of Science Laboratory Technology
B.Sc. Science Laboratory Technology
100 Level – 45
200 Level – 71
300 Level – 110
400 Level – 87
Department of Biochemistry
B.Sc. Biochemistry
100 Level – 18
200 Level – 14
300 Level – 58
400 Level – 51
College of Humanities
Department of African Languages
B.A. Arabic
100 Level – 16
200 Level – 5
300 Level – 2
400 Level – 3
B.A. Hausa
100 Level – 2
300 Level – 2
400 Level – 2
Department of English
B.A. English
100 Level – 2
200 Level – 10
300 Level – 15
400 Level – 22
Department of Islamic Studies and Sharia
B.A. Islamic Studies
100 Level – 8
200 Level – 7
300 Level – 19
400 Level – 10
B.A. Sharia
100 Level – 2
200 Level – 4
College of Social and Management Sciences
Department of Accounting
B.Sc. Accounting
100 Level – 29
200 Level – 28
300 Level – 50
400 Level – 55
Department of Business Administration
B.Sc. Business Administration
100 Level – 46
200 Level – 54
300 Level – 91
400 Level – 94
Department of Political Science
B.Sc. Political Science
100 Level – 49
200 Level – 102
300 Level – 207
400 Level – 185
Department of Sociology
B.Sc. Sociology
100 Level – 45
200 Level – 68
300 Level – 147
400 Level – 162
Department of Economics
B.Sc. Economics
100 Level – 13
200 Level – 36
300 Level – 64
400 Level – 80
Department of Library and Information Sciences
Bachelor of Library and Information Science
100 Level – 39
200 Level – 45
Department of Public Administration
B.Sc. Public Administration
100 Level – 27
200 Level – 24
College of Allied Health Sciences
Department of Nursing Sciences
B.N.Sc. Nursing Science
100 Level – 48
Department of Public Health
B.Sc. Public Health
100 Level – 14
Department of Radiography
B.Rad. Radiography
100 Level – 19
Department of Physiotherapy
D.Pt. Physiotherapy
100 Level – 54
Department of Nutrition
B.Sc. Human Nutrition and Dietetics
100 Level – 7
College of Education
Department of Education Sciences
B.Sc. (Ed) Biology
100 Level – 9
200 Level – 15
300 Level – 32
400 Level – 37
B.Sc. (Ed) Chemistry
100 Level – 2
200 Level – 4
300 Level – 12
400 Level – 10
B.Sc. (Ed) Mathematics
300 Level – 9
B.Sc. (Ed) Physics
100 Level – 1
200 Level – 4
300 Level – 6
400 Level – 5
B.Sc. (Ed) Economics
100 Level – 4
200 Level – 6
300 Level – 21
400 Level – 23
B.Sc. (Ed) Computer Science
100 Level – 10
200 Level – 8
300 Level – 33
400 Level – 15
B.Sc. (Ed) Accounting
200 Level – 5
300 Level – 4
400 Level – 6
B.Sc. (Ed) Home Economics
100 Level – 1
200 Level – 4
300 Level – 1
400 Level – 1
Department of Education Art
B.A. (Ed) Arabic
300 Level – 1
B.A. (Ed) English
100 Level – 2
300 Level – 12
400 Level – 15
B.A. (Ed) Hausa
300 Level – 1
400 Level – 3
B.A. (Ed) Islamic Studies
100 Level – 2
200 Level – 3
300 Level – 6
400 Level – 9
`;

// Helper function to Title Case strings
function toTitleCase(str: string): string {
    if (!str) return '';
    return str
      .toLowerCase()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
}

// Helper to create a fallback code from a name
const createFallbackCode = (name: string) => {
    return name
        .toUpperCase()
        .replace("COLLEGE OF", "")
        .trim()
        .split(' ')
        .filter(word => word.length > 2)
        .map(word => word[0])
        .join('')
        .slice(0, 5) || 'N/A';
}

async function seedAcademicStructure() {
    console.log("Starting academic structure seeding process...");
    const batch: WriteBatch = db.batch();

    const lines = data.trim().split('\n');

    let currentCollegeId: string | null = null;
    let currentDepartmentId: string | null = null;
    let currentProgramId: string | null = null;
    let currentProgramMaxLevel = 4;

    let createdCount = 0;

    for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        if (trimmedLine.startsWith('College of')) {
            const name = trimmedLine.toUpperCase();
            const code = createFallbackCode(name);
            const collegeRef = db.collection('colleges').doc();
            currentCollegeId = collegeRef.id;
            batch.set(collegeRef, { name, code, short_name: code, createdAt: new Date() });
            
            console.log(`Created College: ${name}`);
            createdCount++;

        } else if (trimmedLine.startsWith('Department of')) {
            if (!currentCollegeId) {
                console.error("Found a Department without a College context. Skipping.");
                continue;
            }
            const name = toTitleCase(trimmedLine.replace('Department of ', ''));
            const deptRef = db.collection('departments').doc();
            currentDepartmentId = deptRef.id;
            batch.set(deptRef, { name, collegeId: currentCollegeId, createdAt: new Date() });
            
            console.log(`  Created Department: ${name}`);
            createdCount++;

        } else if (trimmedLine.match(/\b(B\.Sc|B\.A|D\.Pt|B\.Rad|B\.N\.Sc|Bachelor of|B\.Sc\.\s\(Ed\)|B\.A\.\s\(Ed\))\b/i)) {
             if (!currentDepartmentId) {
                console.error("Found a Program without a Department context. Skipping.");
                continue;
            }
            const name = toTitleCase(trimmedLine);
            const programRef = db.collection('programs').doc();
            currentProgramId = programRef.id;
            // A simple guess for max_level, can be adjusted.
            currentProgramMaxLevel = name.includes('D.Pt') ? 6 : (name.includes('B.N.Sc') ? 5 : 4);
            const newProgram = { 
                name, 
                departmentId: currentDepartmentId, 
                max_level: currentProgramMaxLevel, 
                createdAt: new Date(),
                expected_intake: 0, 
            };
            batch.set(programRef, newProgram);
            
            console.log(`    Created Program: ${name}`);
            createdCount++;

        } else if (trimmedLine.match(/^\d{3,4}\s*Level/i)) {
             if (!currentProgramId) {
                console.error("Found a Level without a Program context. Skipping.");
                continue;
            }
            const parts = trimmedLine.split('–');
            const levelMatch = parts[0].match(/(\d+)/);
            const level = levelMatch ? parseInt(levelMatch[0], 10) / 100 : 0;
            const students_count = parts.length > 1 ? parseInt(parts[1].trim(), 10) : 0;

            if (level) {
                const levelRef = db.collection('levels').doc();
                const newLevel = {
                    programId: currentProgramId,
                    level,
                    students_count,
                    createdAt: new Date()
                };
                batch.set(levelRef, newLevel);
                
                console.log(`      Created Level: ${level * 100} with ${students_count} students`);
                createdCount++;
            }
        }
    }

    await batch.commit();
    console.log(`\nAcademic structure seeding complete. Created ${createdCount} total records.`);
}

async function seedCourses() {
    console.log("\nStarting course seeding process...");
    
    // Check if courses exist to prevent re-seeding
    const courseCheck = await db.collection('courses').limit(1).get();
    if (!courseCheck.empty) {
        console.log("Courses collection is not empty. Skipping course seeding to avoid duplicates.");
        return;
    }

    const programsSnapshot = await db.collection('programs').get();
    if (programsSnapshot.empty) {
        console.log("No programs found. Please seed the academic structure first.");
        return;
    }

    const batch = db.batch();
    let coursesCreatedCount = 0;

    const coursePrefixes: { [key: string]: string } = {
        'Computer Science': 'CSC', 'Software Engineering': 'SEN', 'Cyber Security': 'CYB',
        'Information Technology': 'ICT', 'Mathematics': 'MTH', 'Physics': 'PHY', 'Chemistry': 'CHM',
        'Biology': 'BIO', 'Microbiology': 'MCB', 'Biochemistry': 'BCH', 'Accounting': 'ACC',
        'Business Administration': 'BUS', 'Political Science': 'POL', 'Sociology': 'SOC',
        'Economics': 'ECO', 'English': 'ENG', 'History': 'HIS', 'Nursing': 'NUR', 'Arabic': 'ARA',
        'Hausa': 'HAU', 'Islamic Studies': 'ISL', 'Sharia': 'SHR',
    };

    for (const programDoc of programsSnapshot.docs) {
        const program = { id: programDoc.id, ...programDoc.data() };
        const programName = program.name as string;
        const programId = program.id;

        const levelsSnapshot = await db.collection('levels').where('programId', '==', programId).get();
        if (levelsSnapshot.empty) continue;
        
        console.log(`Generating courses for: ${programName}`);

        for (const levelDoc of levelsSnapshot.docs) {
            const level = { id: levelDoc.id, ...levelDoc.data() };
            const levelNumber = level.level;
            
            let courseCount = 0;
            if (levelNumber <= 2) {
                courseCount = Math.floor(Math.random() * (12 - 8 + 1)) + 8; // 8-12
            } else if (levelNumber === 3) {
                courseCount = Math.floor(Math.random() * (8 - 6 + 1)) + 6; // 6-8
            } else {
                courseCount = Math.floor(Math.random() * (6 - 4 + 1)) + 4; // 4-6
            }

            for (let i = 1; i <= courseCount; i++) {
                const prefix = Object.keys(coursePrefixes).find(p => programName.includes(p)) || 'GEN';
                const courseCode = `${prefix}${levelNumber}0${i}`;
                const courseName = `${programName} Course ${levelNumber}0${i}`;
                const credit_unit = Math.floor(Math.random() * 3) + 1; // 1-3
                const exam_type = levelNumber === 1 ? 'CBT' : 'Written';
                
                const courseRef = db.collection('courses').doc();
                batch.set(courseRef, {
                    programId,
                    levelId: level.id,
                    course_code: courseCode,
                    course_name: courseName,
                    credit_unit: credit_unit,
                    exam_type: exam_type,
                    createdAt: new Date(),
                });
                coursesCreatedCount++;
            }
             console.log(`  - Level ${levelNumber}00: Generated ${courseCount} courses.`);
        }
    }

    await batch.commit();
    console.log(`\nCourse seeding complete. Created ${coursesCreatedCount} courses.`);
}


// Check if there is existing data before seeding
async function main() {
    console.log("Checking for existing data...");
    const collegesQuery = db.collection('colleges').where("name", "==", "COLLEGE OF COMPUTING");
    const snapshot = await collegesQuery.get();

    if (!snapshot.empty) {
        console.log("\nWARNING: Academic structure may already exist.");
        console.log("Found at least one college ('COLLEGE OF COMPUTING').");
        console.log("Skipping academic structure seeding to prevent duplicates.");
    } else {
        console.log("No existing academic structure found. Proceeding with structure seeding...");
        await seedAcademicStructure();
    }
    
    // Always attempt to seed courses, the function itself will check if they exist.
    await seedCourses();

    console.log("\n------------------------------------");
    console.log("Seeding process finished.");
    console.log("Please check your Firestore database to confirm the data.");
    console.log("------------------------------------");
}

main().catch(e => {
    console.error("An error occurred during the seeding process:");
    console.error(e);
});
