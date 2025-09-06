
'use server';

import { AnalyzedEntity } from '@/lib/types/ai-importer';
import { db } from '@/lib/firebase';
import { collection, doc, writeBatch, query, where, getDocs, serverTimestamp, getDoc } from 'firebase/firestore';
import { revalidatePath } from 'next/cache';

// Helper function to normalize names for comparison (e.g., "college of science" vs "College of Science")
const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

// Helper to create a fallback code from a name (e.g., "COLLEGE OF SCIENCE" -> "COS")
const createFallbackCode = (name: string) => {
    return name
        .toUpperCase()
        .replace("COLLEGE OF", "")
        .trim()
        .split(' ')
        .filter(word => word.length > 0 && word.length > 2)
        .map(word => word[0])
        .join('')
        .slice(0, 5) || 'N/A';
}

// Helper function to Title Case strings (e.g., "computer science" -> "Computer Science")
function toTitleCase(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}


export async function saveAnalyzedData(
    entities: AnalyzedEntity[]
): Promise<{ success: boolean; message: string }> {
    if (!entities || entities.length === 0) {
        return { success: false, message: 'No entities to save.' };
    }

    const batch = writeBatch(db);
    let createdCount = 0;
    let errorCount = 0;
    const errors: string[] = [];
    
    // This map is critical. It translates the AI's temporary ID to a permanent Firestore ID.
    const idMap = new Map<string, string>(); 
    // This map stores the entity type for each Firestore ID.
    const typeMap = new Map<string, AnalyzedEntity['type']>();

    try {
        // --- Pre-fetch existing data to prevent duplicates ---
        const existingCollegesSnap = await getDocs(query(collection(db, 'colleges')));
        const existingColleges = new Map(existingCollegesSnap.docs.map(d => [normalize(d.data().name), d.id]));
        
        const existingDepartmentsSnap = await getDocs(query(collection(db, 'departments')));
        const existingDepartments = new Map<string, { id: string; collegeId: string }>();
        existingDepartmentsSnap.forEach(d => {
            const data = d.data();
            // Create a unique key for a department based on its name and its parent college
            const key = `${normalize(data.name)}-${data.collegeId}`;
            existingDepartments.set(key, { id: d.id, collegeId: data.collegeId });
        });
        
        const entityTypes = ['College', 'Department', 'Program', 'Level', 'Course'];

        for (const type of entityTypes) {
            const itemsToProcess = entities.filter(e => e.type === type);

            for (const item of itemsToProcess) {
                try {
                    let parentDocId: string | null | undefined = item.parentId ? idMap.get(item.parentId) : null;
                    let docRef;

                    if (item.type === 'College') {
                        const formattedName = item.name.toUpperCase();
                        const normalizedName = normalize(formattedName);
                        const existingId = existingColleges.get(normalizedName);
                        
                        if (existingId) {
                            // It already exists, so we map the AI's ID to the existing Firestore ID.
                            idMap.set(item.id, existingId);
                            typeMap.set(existingId, 'College');
                        } else {
                            // It's new, create it and map the ID.
                            docRef = doc(collection(db, 'colleges'));
                            const code = item.properties.code || createFallbackCode(formattedName);
                            batch.set(docRef, { name: formattedName, code, createdAt: serverTimestamp() });
                            idMap.set(item.id, docRef.id);
                            typeMap.set(docRef.id, 'College');
                            existingColleges.set(normalizedName, docRef.id); // Add to our map for this run
                            createdCount++;
                        }
                    } else if (item.type === 'Department') {
                        if (!parentDocId) {
                             errors.push(`Department "${item.name}" is missing a College parent.`);
                             errorCount++;
                             continue;
                        }
                        const formattedName = toTitleCase(item.name);
                        const normalizedName = normalize(formattedName);
                        const mapKey = `${normalizedName}-${parentDocId}`;
                        const existing = existingDepartments.get(mapKey);
                        
                        if (existing) {
                            idMap.set(item.id, existing.id);
                            typeMap.set(existing.id, 'Department');
                        } else {
                           docRef = doc(collection(db, 'departments'));
                           batch.set(docRef, { name: formattedName, collegeId: parentDocId, createdAt: serverTimestamp() });
                           idMap.set(item.id, docRef.id);
                           typeMap.set(docRef.id, 'Department');
                           existingDepartments.set(mapKey, { id: docRef.id, collegeId: parentDocId });
                           createdCount++;
                        }
                    } else if (item.type === 'Program') {
                         let departmentId: string | null = parentDocId;
                         const parentType = item.parentId ? typeMap.get(idMap.get(item.parentId)!) : null;

                        // --- Orphan Program Handling ---
                        // If the program's parent isn't a department, we must create default ones.
                        if (!departmentId || parentType !== 'Department') {
                            const collegeName = "ORPHANED PROGRAMS COLLEGE";
                            let collegeId = existingColleges.get(normalize(collegeName));
                            
                            // Create default college if it doesn't exist
                            if (!collegeId) {
                                const collegeRef = doc(collection(db, 'colleges'));
                                batch.set(collegeRef, { name: collegeName, code: 'ORPHAN', createdAt: serverTimestamp() });
                                collegeId = collegeRef.id;
                                existingColleges.set(normalize(collegeName), collegeId);
                                createdCount++;
                            }

                            const deptName = `Default Department for ${toTitleCase(item.name)}`;
                            const mapKey = `${normalize(deptName)}-${collegeId}`;
                            let departmentInfo = existingDepartments.get(mapKey);

                            if (!departmentInfo) {
                                const deptRef = doc(collection(db, 'departments'));
                                batch.set(deptRef, { name: deptName, collegeId: collegeId, createdAt: serverTimestamp() });
                                departmentId = deptRef.id;
                                existingDepartments.set(mapKey, { id: departmentId, collegeId: collegeId });
                                createdCount++;
                            } else {
                                departmentId = departmentInfo.id;
                            }
                        }

                        docRef = doc(collection(db, 'programs'));
                        batch.set(docRef, { 
                            name: toTitleCase(item.name), 
                            departmentId: departmentId, 
                            max_level: item.properties.max_level || 4,
                            createdAt: serverTimestamp() 
                        });
                        idMap.set(item.id, docRef.id);
                        typeMap.set(docRef.id, 'Program');
                        createdCount++;
                    } else if (item.type === 'Level') {
                         if (!parentDocId || typeMap.get(parentDocId) !== 'Program') throw new Error(`Level "${item.name}" is missing a Program parent.`);
                        docRef = doc(collection(db, 'levels'));
                        batch.set(docRef, { 
                            programId: parentDocId, 
                            level: parseInt(item.name.match(/\d+/)?.[0] || '1'),
                            students_count: item.properties.students_count || 0,
                            createdAt: serverTimestamp()
                        });
                        idMap.set(item.id, docRef.id);
                        typeMap.set(docRef.id, 'Level');
                        createdCount++;
                    } else if (item.type === 'Course') {
                         if (!parentDocId || typeMap.get(parentDocId) !== 'Level') throw new Error(`Course "${item.name}" is missing a Level parent.`);
                        docRef = doc(collection(db, 'courses'));

                        const levelDocSnap = await getDoc(doc(db, 'levels', parentDocId));
                        let programId = null;
                        if(levelDocSnap.exists()) {
                            const levelData = levelDocSnap.data();
                            if (levelData && levelData.programId) {
                                programId = levelData.programId;
                            } else {
                                // If programId is not on the level, maybe we can find it via the idMap from program creation
                                for (const [key, value] of typeMap.entries()) {
                                    if(value === 'Program' && idMap.get(key) === parentDocId) {
                                        // This is a complex case, would need more robust logic
                                    }
                                }
                            }
                        }

                        batch.set(docRef, { 
                            levelId: parentDocId, 
                            programId: programId,
                            course_code: (item.properties.course_code || item.name).toUpperCase(),
                            course_name: toTitleCase(item.name),
                            credit_unit: item.properties.credit_unit || 3,
                            exam_type: item.properties.exam_type || 'Written',
                            createdAt: serverTimestamp() 
                        });
                        idMap.set(item.id, docRef.id);
                        typeMap.set(docRef.id, 'Course');
                        createdCount++;
                    }

                } catch (e: any) {
                    errorCount++;
                    errors.push(`Error processing "${item.name}": ${e.message}`);
                }
            }
        }

        if (errorCount > 0) {
            return { success: false, message: `Save failed. ${errorCount} errors occurred. First error: ${errors[0]}` };
        }
        
        await batch.commit();

        revalidatePath('/data-creation', 'layout');

        return { success: true, message: `Successfully created ${createdCount} new records.` };

    } catch (error: any) {
        console.error('Error saving analyzed data:', error);
        return { success: false, message: `An unexpected error occurred: ${error.message}` };
    }
}
