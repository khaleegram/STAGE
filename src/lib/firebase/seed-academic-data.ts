
import { config } from 'dotenv';
config();

import { db } from './firebase-admin';
import { CollectionReference, WriteBatch } from 'firebase-admin/firestore';

// Hardcoded data from the user's document
const academicData = `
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

const venueData = [
    { name: 'Muhammad Lawal Kaita Up Left', code: 'MLKUL', capacity: 50, venue_type: 'Written' },
    { name: 'Muhammad Lawal Kaita Up Right', code: 'MLKUR', capacity: 50, venue_type: 'Written' },
    { name: 'Muhammad Lawal Kaita', code: 'MLK', capacity: 312, venue_type: 'Written' },
    { name: 'Block H Up', code: 'BHU', capacity: 90, venue_type: 'Written' },
    { name: 'Block H Down', code: 'BHD', capacity: 50, venue_type: 'Written' },
    { name: 'Block I Up', code: 'BIU', capacity: 90, venue_type: 'Written' },
    { name: 'Block I Down LR1', code: 'BIDLR1', capacity: 50, venue_type: 'Written' },
    { name: 'Block I Down LR2', code: 'BIDLR2', capacity: 50, venue_type: 'Written' },
    { name: 'Block J1', code: 'BJ1', capacity: 90, venue_type: 'Written' },
    { name: 'Block J2', code: 'BJ2', capacity: 50, venue_type: 'Written' },
    { name: 'Block J3', code: 'BJ3', capacity: 50, venue_type: 'Written' },
    { name: 'Out Hall', code: 'OH', capacity: 160, venue_type: 'Written' },
    { name: 'New Block Down 1', code: 'NBD1', capacity: 50, venue_type: 'Written' },
    { name: 'New Block Down 2', code: 'NBD2', capacity: 50, venue_type: 'Written' },
    { name: 'New Block Up 1', code: 'NBU1', capacity: 50, venue_type: 'Written' },
    { name: 'New Block Up 2', code: 'NBU2', capacity: 50, venue_type: 'Written' },
    { name: 'Ado Garki Hall', code: 'AGH', capacity: 320, venue_type: 'Written' },
    { name: 'Block D', code: 'BD', capacity: 90, venue_type: 'Written' },
    { name: 'Block E', code: 'BE', capacity: 90, venue_type: 'Written' },
    { name: 'Block F', code: 'BF', capacity: 90, venue_type: 'Written' },
    { name: 'Block C', code: 'BC', capacity: 90, venue_type: 'Written' },
    { name: 'Block A Down', code: 'BAD', capacity: 44, venue_type: 'Written' },
    { name: 'Block A Up L1', code: 'BAUL1', capacity: 50, venue_type: 'Written' },
    { name: 'Block A Up L2', code: 'BAUL2', capacity: 50, venue_type: 'Written' },
    { name: 'Multi Purpose Hall', code: 'MPH', capacity: 160, venue_type: 'Written' },
    { name: 'New Hall 1', code: 'NH1', capacity: 60, venue_type: 'Written' },
    { name: 'New Hall 2', code: 'NH2', capacity: 60, venue_type: 'Written' },
    { name: 'New Hall 3', code: 'NH3', capacity: 60, venue_type: 'Written' },
    { name: 'New Hall 4', code: 'NH4', capacity: 60, venue_type: 'Written' },
    { name: 'CBT Center A', code: 'CBT-A', capacity: 250, venue_type: 'CBT' },
    { name: 'CBT Center B', code: 'CBT-B', capacity: 250, venue_type: 'CBT' },
];

const staffData = [
  { name: 'Khadijah Salihu Abubakar', college: 'SMS', department: 'Accounting', phone: '07032203324' },
  { name: 'Mustapha Usman', college: 'SMS', department: 'Accounting', phone: '08038483990' },
  { name: 'Umar Aliyu', college: 'SMS', department: 'Accounting', phone: '08032841757' },
  { name: 'Rabi\'u Ya\'u Muhammad', college: 'SMS', department: 'Accounting', phone: '08034582943' },
  { name: 'Muhammad Inuwa Lawal', college: 'SMS', department: 'Accounting', phone: '08032555279' },
  { name: 'Dikko Bello', college: 'SMS', department: 'Accounting', phone: '08036302677' },
  { name: 'Dr. Sulaiman Muhammd Rahama', college: 'HUM', department: 'African Languages', phone: '08036078298' },
  { name: 'Mal. Mukhtar Ahmad', college: 'HUM', department: 'African Languages', phone: '08038490132' },
  { name: 'Malama Bilkisu Yusuf Ali', college: 'HUM', department: 'African Languages', phone: '08064159965' },
  { name: 'Mal. Shaarani Naannabi Muazu', college: 'HUM', department: 'African Languages', phone: '07035078761' },
  { name: 'Mal. Usman Sa\'ad', college: 'HUM', department: 'African Languages', phone: '08082320353' },
  { name: 'Mal. Mustapha Wali Sambo', college: 'HUM', department: 'African Languages', phone: '07061305340' },
  { name: 'Dr. Isma\'il Lawal Mara', college: 'HUM', department: 'African Languages', phone: '07061139882' },
  { name: 'Dr. Hajir Khamis Haroun', college: 'HUM', department: 'African Languages', phone: '08166676692' },
  { name: 'Abubakar Musa', college: 'NAS', department: 'Biochemistry', phone: '07038125505' },
  { name: 'Salisu Yusuf Yahaya', college: 'NAS', department: 'Biochemistry', phone: '08060110903' },
  { name: 'Maryam Hussain', college: 'NAS', department: 'Microbiology', phone: '08164322638' },
  { name: 'KABIR SULAIMAN', college: 'NAS', department: 'Biochemistry', phone: '08034638985' },
  { name: 'Faisal Lawal Canada', college: 'NAS', department: 'Biochemistry', phone: '08069768071' },
  { name: 'Ibrahim Shamsuddeen', college: 'NAS', department: 'Biological Sciences', phone: '07039083978' },
  { name: 'KHALID LAWAL', college: 'NAS', department: 'Biological Sciences', phone: '08133111678' },
  { name: 'Wasila Hamisu', college: 'NAS', department: 'Biological Sciences', phone: '08138157851' },
  { name: 'Hafisat Sani Rabiu', college: 'NAS', department: 'Biological Sciences', phone: '08107973042' },
  { name: 'Halliru Sani Bawale', college: 'NAS', department: 'Biological Sciences', phone: '07032090077' },
  { name: 'ABBA AMIRU', college: 'NAS', department: 'Biological Sciences', phone: '07036654130' },
  { name: 'Kamaludden Lamido', college: 'SMS', department: 'Business Administration', phone: '08065991936' },
  { name: 'Fatima Sani Stores', college: 'SMS', department: 'Business Administration', phone: '08037035840' },
  { name: 'Abubakar Umar', college: 'SMS', department: 'Business Administration', phone: '08031834559' },
  { name: 'Salim Rufa\'i', college: 'SMS', department: 'Business Administration', phone: '07033454846' },
  { name: 'Jabir Lawal Kankia', college: 'SMS', department: 'Business Administration', phone: '08033697926' },
  { name: 'Lirwanu Salisu', college: 'NAS', department: 'Chemistry', phone: '08105054749' },
  { name: 'Maryam Ismail Balarabe', college: 'NAS', department: 'Chemistry', phone: '07039888700' },
  { name: 'Dr. Abdulrazak Tukur', college: 'NAS', department: 'Chemistry', phone: '08030543234' },
  { name: 'Ashiru Mairuwa', college: 'NAS', department: 'Chemistry', phone: '07068139849' },
  { name: 'Nasiru M. Musa', college: 'NAS', department: 'Chemistry', phone: '08066186585' },
  { name: 'Muhammad Idris Ruma', college: 'NAS', department: 'Chemistry', phone: '09065537529' },
  { name: 'MUHAMMAD LAWAL BALARABE', college: 'NAS', department: 'Chemistry', phone: '09036852808' },
  { name: 'Rukayya Musa Isma\'il', college: 'CIS', department: 'Computing and Info Science', phone: '08031177536' },
  { name: 'Suleiman Abdullahi', college: 'CIS', department: 'Computing and Info Science', phone: '08036531577' },
  { name: 'Abdulmajid Aminu Mika\'il', college: 'CIS', department: 'Computing and Info Science', phone: '08143070320' },
  { name: 'Nuruddeen Usman A/Hamid', college: 'CIS', department: 'Computing and Info Science', phone: '08032677493' },
  { name: 'Auwal Mustapha Muhammad', college: 'CIS', department: 'Computing and Info Science', phone: '08063243554' },
  { name: 'Yakubu Ibrahim Galadima', college: 'CIS', department: 'Computing and Info Science', phone: '08069814310' },
  { name: 'Kamilu Yusuf', college: 'CIS', department: 'Computing and Info Science', phone: '08067500708' },
  { name: 'Abdulmalik Umar', college: 'CIS', department: 'Computing and Info Science', phone: '08135560317' },
  { name: 'Raji Egigogo Abdullahi', college: 'CIS', department: 'Computing and Info Science', phone: '08036531577' },
  { name: 'Muhammad Tijjani Naniya', college: 'CIS', department: 'Computing and Info Science', phone: '08143070320' },
  { name: 'Barira Hamisu', college: 'CIS', department: 'Computing and Info Science', phone: '08036786967' },
  { name: 'USMAN MAHMUD', college: 'CIS', department: 'Computing and Info Science', phone: '08066298546' },
  { name: 'Suleiman Musa', college: 'CIS', department: 'Computing and Info Science', phone: '08034175837' },
  { name: 'Rabi\'u Sani', college: 'SMS', department: 'Economics', phone: '08066451286' },
  { name: 'Ibrahim Sami Dan-Mushi', college: 'SMS', department: 'Economics', phone: '07067739727' },
  { name: 'Rabi\'atu Abubakar Abdulkadir', college: 'SMS', department: 'Economics', phone: '08037714480' },
  { name: 'Bature Salisu', college: 'SMS', department: 'Economics', phone: '09030304070' },
  { name: 'Dr. Kabir Musa Alhaji', college: 'SMS', department: 'Economics', phone: '8139197938' },
  { name: 'Dr. Muhammad Ibrahim Abdullahi', college: 'HUM', department: 'English', phone: '08065087009' },
  { name: 'Ubaidu Usman', college: 'HUM', department: 'English', phone: '07037962300' },
  { name: 'A\'isha Aliyu Garba', college: 'HUM', department: 'English', phone: '08032889943' },
  { name: 'Bello Wali', college: 'HUM', department: 'English', phone: '08039505815' },
  { name: 'Aminu Tijjani Balagirawa', college: 'HUM', department: 'English', phone: '08032491637' },
  { name: 'Ahmad Aliyu', college: 'HUM', department: 'English', phone: '08034504326' },
  { name: 'Yasmeen Umar Jibia', college: 'HUM', department: 'English', phone: '08034579334' },
  { name: 'Usman Zakari Ibrahim', college: 'HUM', department: 'English', phone: '08032602050' },
  { name: 'Dr. Muhammad Abbas Usman', college: 'HUM', department: 'Islamic Studies', phone: '07037417785' },
  { name: 'Dr. Muhammad Habib Abubakar', college: 'HUM', department: 'Islamic Studies', phone: '07058237576' },
  { name 'Mal. Nasiru Abdurrahman', college: 'HUM', department: 'Islamic Studies', phone: '08060771095' },
  { name: 'DR. AMINU ISMAIL ABDULKADIR', college: 'HUM', department: 'Islamic Studies', phone: '08146174746' },
  { name: 'Mal. Umar Muhammad', college: 'HUM', department: 'Islamic Studies', phone: '08165184033' },
  { name: 'Faida Salihu', college: 'SMS', department: 'LIS', phone: '08037520441' },
  { name: 'Muntari Ibrahim', college: 'SMS', department: 'LIS', phone: '08032302940' },
  { name: 'Abdulrashid Labaran', college: 'SMS', department: 'LIS', phone: '08138650490' },
  { name: 'Zainab Tukur', college: 'SMS', department: 'LIS', phone: '08030604139' },
  { name: 'Umma Sani Bakori', college: 'SMS', department: 'LIS', phone: '08038187841' },
  { name: 'Mukhtar Rabiu', college: 'NAS', department: 'Mathematics & Statistic', phone: '07033203491/07031757825' },
  { name: 'Kabir Abubakar Kantsi', college: 'NAS', department: 'Mathematics & Statistic', phone: '08060478553' },
  { name: 'Isah Usman', college: 'NAS', department: 'Microbiology', phone: '08030560631' },
  { name: 'Mustapha Ahmad', college: 'NAS', department: 'Microbiology', phone: '08033008128' },
  { name: 'Ibrahim Abdullahi Dallhatu', college: 'NAS', department: 'Microbiology', phone: '07032384348' },
  { name: 'Suleiman Shuibu', college: 'NAS', department: 'Physics', phone: '08037280759' },
  { name: 'Asma\'u Na\'iya Sada', college: 'NAS', department: 'Biochemistry', phone: '08038937191' },
  { name: 'Aminu Samaila', college: 'NAS', department: 'Physics', phone: '07063506864' },
  { name: 'Mustapha Sani', college: 'NAS', department: 'Physics', phone: '08060207115' },
  { name: 'Murtala Adamu', college: 'SMS', department: 'Political Science', phone: '07069588266' },
  { name: 'Abdulwahab Kaura', college: 'SMS', department: 'Political Science', phone: '08167074546' },
  { name: 'Haruna Adamu Abdullahi', college: 'SMS', department: 'Political Science', phone: '07037084792' },
  { name 'Nasiru Mansur', college: 'SMS', department: 'Political Science', phone: '08067913300' },
  { name: 'Abdurrashid Dalha', college: 'SMS', department: 'Political Science', phone: '08062598878' },
  { name: 'Adamu Haruna Alleiro', college: 'SMS', department: 'Political Science', phone: '08130909050' },
  { name: 'Tukur Bello', college: 'SMS', department: 'Political Science', phone: '08069554662' },
  { name: 'Malama AISHATU ABDULRAHMAN', college: 'EDU', department: 'Science & Vocational Edu.', phone: '08067067213' },
  { name: 'Umar Adamu', college: 'EDU', department: 'Science & Vocational Edu.', phone: '08064303642' },
  { name: 'Naziru Abdullahi', college: 'NAS', department: 'SLT', phone: '08131916976' },
  { name: 'Yusuf Abdulrahman', college: 'NAS', department: 'SLT', phone: '07033621309' },
  { name: 'Hafsat Almu Gafai', college: 'NAS', department: 'SLT', phone: '08169930705' },
  { name: 'Mustapha Sani Yauri', college: 'NAS', department: 'SLT', phone: '09036429598/08141334261' },
  { name: 'Umar Ibrahim Mikhail', college: 'NAS', department: 'SLT', phone: '07036659645' },
  { name: 'Rafia Muhammad Kabir', college: 'NAS', department: 'SLT', phone: '07030809293' },
  { name: 'Abdulsamid Sa\'idu', college: 'SMS', department: 'Sociology', phone: '07036354353' },
  { name: 'Muhammad Inuwa', college: 'SMS', department: 'Sociology', phone: '08055567262' },
  { name: 'Aminu Sirajo', college: 'SMS', department: 'Sociology', phone: '07069205705' },
  { name: 'Musa Aishat Sulaiman', college: 'SMS', department: 'Sociology', phone: '08033001043' },
  { name: 'Sabitu Muhammad Daura', college: 'SMS', department: 'Sociology', phone: '07061322326' },
  { name: 'Imam Sanusi Abubakar', college: 'SMS', department: 'Sociology', phone: '08069772179' },
  { name: 'Ishaq Usman Karofi', college: 'SMS', department: 'Sociology', phone: '09030085091' },
  { name: 'Auwal Abubakar', college: 'SMS', department: 'Sociology', phone: '07030953354' },
  { name: 'Abubakar Muhammad Yawuri', college: 'SMS', department: 'Sociology', phone: '08139044683' },
];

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
        .filter(word => word.length > 2 && word !== 'AND')
        .map(word => word[0])
        .join('')
        .slice(0, 5) || 'N/A';
}

async function clearCollection(collectionName: string) {
    console.log(`Clearing ${collectionName} collection...`);
    const collectionRef = db.collection(collectionName);
    const snapshot = await collectionRef.limit(500).get();
    
    if (snapshot.empty) {
        console.log(`${collectionName} is already empty.`);
        return;
    }

    let batch = db.batch();
    let count = 0;
    for(const doc of snapshot.docs) {
        batch.delete(doc.ref);
        count++;
        if (count === 499) {
            await batch.commit();
            batch = db.batch();
            count = 0;
        }
    }
    if (count > 0) {
      await batch.commit();
    }

    console.log(`${collectionName} collection cleared.`);

    // Recurse if there are more documents to delete
    if (snapshot.size === 500) {
        await clearCollection(collectionName);
    }
}

async function clearSubcollections(collectionName: string, subCollectionName: string) {
    console.log(`Clearing ${subCollectionName} subcollections from ${collectionName}...`);
    const parentCollectionRef = db.collection(collectionName);
    const parentSnapshot = await parentCollectionRef.get();

    for (const parentDoc of parentSnapshot.docs) {
        await clearCollection(`${collectionName}/${parentDoc.id}/${subCollectionName}`);
    }
    console.log(`${subCollectionName} subcollections cleared.`);
}


async function seedAcademicStructure() {
    console.log("Starting academic structure seeding process...");
    
    const collegesSnapshot = await db.collection('colleges').limit(1).get();
    if (!collegesSnapshot.empty) {
        console.log("\nWARNING: Academic structure may already exist.");
        console.log(`Found at least one college ('${collegesSnapshot.docs[0].data().name}').`);
        console.log("Skipping academic structure seeding to prevent duplicates.");
        return;
    }

    const batch: WriteBatch = db.batch();
    const lines = academicData.trim().split('\n');

    let currentCollegeId: string | null = null;
    let currentDepartmentId: string | null = null;
    let currentProgramId: string | null = null;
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
            console.log(`Creating College: ${name}`);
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
            console.log(`  Creating Department: ${name}`);
            createdCount++;
        } else if (trimmedLine.match(/\b(B\.Sc|B\.A|D\.Pt|B\.Rad|B\.N\.Sc|Bachelor of|B\.Sc\.\s?\(Ed\)|B\.A\.\s?\(Ed\))\b/i)) {
             if (!currentDepartmentId) {
                console.error("Found a Program without a Department context. Skipping.");
                continue;
            }
            const name = toTitleCase(trimmedLine);
            const programRef = db.collection('programs').doc();
            currentProgramId = programRef.id;
            const max_level = name.includes('D.Pt') ? 6 : (name.includes('B.N.Sc') ? 5 : 4);
            batch.set(programRef, { name, departmentId: currentDepartmentId, max_level, createdAt: new Date(), expected_intake: 0 });
            console.log(`    Creating Program: ${name}`);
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
                batch.set(levelRef, { programId: currentProgramId, level, students_count, createdAt: new Date() });
                console.log(`      Creating Level: ${level * 100} with ${students_count} students`);
                createdCount++;
            }
        }
    }

    await batch.commit();
    console.log(`\nAcademic structure seeding complete. Created ${createdCount} total records.`);
}

async function seedCourses() {
    console.log("\nStarting course seeding process...");
    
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
        'Hausa': 'HAU', 'Islamic Studies': 'ISL', 'Sharia': 'SHR', 'Radiography': 'RAD', 'Physiotherapy': 'PHY',
        'Public Health': 'PUB', 'Nutrition': 'NUT', 'Library': 'LIS', 'Public Administration': 'PAD',
        'Science Laboratory Technology': 'SLT', 'Home Economics': 'HEC'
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
            const levelNumber = level.level as number;
            
            let courseCount = 0;
            if (levelNumber <= 2) {
                courseCount = Math.floor(Math.random() * (12 - 8 + 1)) + 8; // 8-12
            } else if (levelNumber === 3) {
                courseCount = Math.floor(Math.random() * (8 - 6 + 1)) + 6; // 6-8
            } else {
                courseCount = Math.floor(Math.random() * (6 - 4 + 1)) + 4; // 4-6
            }

            for (let i = 1; i <= courseCount; i++) {
                 const prefixKey = Object.keys(coursePrefixes).find(p => programName.toLowerCase().includes(p.toLowerCase()));
                 const prefix = prefixKey ? coursePrefixes[prefixKey] : 'GEN';
                 const courseCode = `${prefix}${levelNumber}0${i}`;
                 const courseName = `${toTitleCase(prefixKey || 'General')} Course ${levelNumber}0${i}`;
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

async function seedVenues() {
    console.log("\nSeeding venues...");
    const batch = db.batch();
    for (const venue of venueData) {
        const venueRef = db.collection('venues').doc();
        batch.set(venueRef, { ...venue, createdAt: new Date() });
    }
    await batch.commit();
    console.log(`${venueData.length} venues seeded successfully.`);
}

async function seedStaff() {
    console.log("\nSeeding staff...");
    const batch = db.batch();
    const collegesSnap = await db.collection('colleges').get();
    const deptsSnap = await db.collection('departments').get();

    const collegeMap = new Map(collegesSnap.docs.map(doc => [doc.data().code, doc.id]));
    const deptMap = new Map(deptsSnap.docs.map(doc => [doc.data().name, {id: doc.id, collegeId: doc.data().collegeId}]));

    const collegeNameToId = new Map(collegesSnap.docs.map(doc => [doc.data().name.toLowerCase(), doc.id]));
    const collegeCodeToName = new Map<string, string>();
    collegeNameToId.forEach((id, name) => {
        const code = createFallbackCode(name.toUpperCase());
        collegeCodeToName.set(code, name);
    })

    const deptNameToInfo = new Map(deptsSnap.docs.map(doc => {
        const data = doc.data();
        return [data.name.toLowerCase(), { id: doc.id, collegeId: data.collegeId }];
    }));


    const collegeCodeMapping: { [key: string]: string } = {
        'SMS': 'COLLEGE OF SOCIAL AND MANAGEMENT SCIENCES',
        'HUM': 'COLLEGE OF HUMANITIES',
        'NAS': 'COLLEGE OF NATURAL AND APPLIED SCIENCES',
        'CIS': 'COLLEGE OF COMPUTING',
        'EDU': 'COLLEGE OF EDUCATION',
        // Add other mappings if they exist in the data
    };

    const departmentNameMapping: { [key: string]: string } = {
        'LIS': 'Library and Information Sciences',
        'Computing and Info Science': 'Computer and Information Technology',
        'SLT': 'Science Laboratory Technology',
        'Science & Vocational Edu.': 'Education Sciences',
        'Mathematics & Statistic': 'Mathematics and Statistics'
    };


    for (const staff of staffData) {
        const staffRef = db.collection('staffs').doc();
        const collegeName = collegeCodeMapping[staff.college] || staff.college;
        const collegeId = collegeNameToId.get(collegeName.toLowerCase());
        
        let departmentName = departmentNameMapping[staff.department] || staff.department;
        const departmentInfo = deptNameToInfo.get(departmentName.toLowerCase());


        if (!collegeId) {
             console.warn(`Could not find college for staff: ${staff.name} (College: ${collegeName})`);
             continue;
        }

        if (!departmentInfo) {
            console.warn(`Could not find department for staff: ${staff.name} (Department: ${departmentName})`);
            continue;
        }

        if (departmentInfo.collegeId !== collegeId) {
             console.warn(`Department-College mismatch for staff ${staff.name}: Dept ${departmentName} is not in College ${collegeName}`);
             continue;
        }


        batch.set(staffRef, { 
            name: toTitleCase(staff.name),
            email: `${staff.name.toLowerCase().replace(/[^a-z]/g, '.')}@qalam.edu.ng`,
            phone: staff.phone,
            position: 'Lecturer', // Default position
            departmentId: departmentInfo.id,
            collegeId: collegeId, 
            createdAt: new Date() 
        });
    }
    await batch.commit();
    console.log(`${staffData.length} staff members seeded successfully.`);
}

async function seedCombinedCourses() {
    console.log("\nSeeding combined courses...");
    const batch = db.batch();
    
    // Get all courses from 300 and 400 levels
    const courses300Snap = await db.collectionGroup('courses').where('exam_type', '==', 'Written').get();
    const eligibleCourses = courses300Snap.docs
        .map(doc => ({ id: doc.id, ...doc.data() as any}))
        .filter(c => c.levelId);

    if (eligibleCourses.length < 2) {
        console.log("Not enough eligible courses to create combinations.");
        return;
    }
    
    const programsSnap = await db.collection('programs').get();
    const programs = programsSnap.docs.map(d => ({id: d.id, ...d.data() as any}));

    const getProgram = (programId: string) => programs.find(p => p.id === programId);
    
    const combinationPairs = [
      ['B.sc. Software Engineering', 'B.sc. Computer Science'],
      ['B.sc. Biology', 'B.sc. Microbiology'],
      ['B.sc. Economics', 'B.sc. Accounting'],
      ['B.a. (ed) English', 'B.a. English'],
      ['B.a. (ed) Islamic Studies', 'B.a. Islamic Studies'],
    ];

    let createdCount = 0;

    for (let i = 0; i < 50; i++) {
        if (createdCount >= 50) break;

        // Pick a random pair of programs to combine
        const pair = combinationPairs[Math.floor(Math.random() * combinationPairs.length)];
        const prog1 = programs.find(p => p.name.toLowerCase() === pair[0].toLowerCase());
        const prog2 = programs.find(p => p.name.toLowerCase() === pair[1].toLowerCase());

        if (!prog1 || !prog2) continue;

        // Find courses in these programs
        const prog1Courses = eligibleCourses.filter(c => c.programId === prog1.id);
        const prog2Courses = eligibleCourses.filter(c => c.programId === prog2.id);

        if (prog1Courses.length === 0 || prog2Courses.length === 0) continue;
        
        // Pick a random course from the first program to be the base
        const baseCourse = prog1Courses[Math.floor(Math.random() * prog1Courses.length)];

        // Ensure this course hasn't been used as a base already
        const existingComboSnap = await db.collection('combined_courses').where('base_course_id', '==', baseCourse.id).get();
        if(!existingComboSnap.empty) {
            i--; // try again
            continue;
        }

        // Find a course from the second program at the same level
        const levelSnap = await db.collection('levels').doc(baseCourse.levelId).get();
        const levelData = levelSnap.data();
        if(!levelData) continue;

        const correspondingLevelSnap = await db.collection('levels').where('programId', '==', prog2.id).where('level', '==', levelData.level).get();
        if(correspondingLevelSnap.empty) continue;
        const correspondingLevelId = correspondingLevelSnap.docs[0].id;


        // Create the combined course record
        const combinedCourseRef = db.collection('combined_courses').doc();
        batch.set(combinedCourseRef, {
            base_course_id: baseCourse.id,
            course_code: baseCourse.course_code,
            course_name: baseCourse.course_name,
            exam_type: baseCourse.exam_type,
            createdAt: new Date(),
        });

        // Add offerings
        const offering1Ref = combinedCourseRef.collection('offerings').doc();
        batch.set(offering1Ref, { programId: prog1.id, levelId: baseCourse.levelId });

        const offering2Ref = combinedCourseRef.collection('offerings').doc();
        batch.set(offering2Ref, { programId: prog2.id, levelId: correspondingLevelId });
        
        createdCount++;
        console.log(`  - Combined ${baseCourse.course_code} for ${prog1.name} and ${prog2.name}`);
    }


    await batch.commit();
    console.log(`\nCombined course seeding complete. Created ${createdCount} combinations.`);
}

async function main() {
    console.log("Starting full data seeding process...");
    
    // Clear existing data
    await clearSubcollections('combined_courses', 'offerings');
    await clearCollection('courses');
    await clearCollection('venues');
    await clearCollection('staffs');
    await clearCollection('combined_courses');
    
    // Seed new data
    await seedAcademicStructure();
    await seedVenues();
    await seedStaff();
    await seedCourses();
    await seedCombinedCourses();

    console.log("\n------------------------------------");
    console.log("Seeding process finished.");
    console.log("Please check your Firestore database to confirm the data.");
    console.log("------------------------------------");
}

main().catch(e => {
    console.error("An error occurred during the seeding process:");
    console.error(e);
});
