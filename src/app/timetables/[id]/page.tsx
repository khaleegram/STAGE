
'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { TimetableDisplay } from '@/components/timetable/timetable-display';
import { getTimetableById } from '../actions';
import { GenerateExamTimetableOutput } from '@/ai/flows/generate-exam-timetable';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import Link from 'next/link';


export default function TimetablePage() {
  const params = useParams();
  const id = params.id as string;
  
  const [timetableResult, setTimetableResult] = useState<GenerateExamTimetableOutput | null>(null);
  const [timetableName, setTimetableName] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!id) return;

    const fetchTimetable = async () => {
      setIsLoading(true);
      setError(null);
      const { data, error: fetchError } = await getTimetableById(id);

      if (fetchError) {
        setError(fetchError);
        toast({ title: 'Error', description: fetchError, variant: 'destructive' });
      } else if (data) {
        setTimetableResult({
            scheduled_exams: data.scheduled_exams,
            unscheduled_exams: data.unscheduled_exams,
            conflicts: data.conflicts,
            summary_report: data.summary_report,
            recommendations: data.recommendations,
        });
        setTimetableName(data.name);
      }
      setIsLoading(false);
    };

    fetchTimetable();
  }, [id, toast]);
  
  const handleSave = () => {
     toast({ title: 'Info', description: 'This timetable is already saved.' });
  }
  
  // Dummy function as it is not applicable on this page
  const handleApplyRecommendation = () => {
    toast({ title: 'Info', description: 'To apply recommendations, please start a new generation process.' });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">{isLoading ? "Loading Timetable..." : timetableName}</h1>
            <p className="text-muted-foreground">Viewing saved timetable details.</p>
        </div>
        <Button asChild variant="outline">
            <Link href="/timetables">
                &larr; Back to Timetables
            </Link>
        </Button>
      </div>
      <TimetableDisplay 
        result={timetableResult} 
        isLoading={isLoading} 
        error={error} 
        onSave={handleSave}
        onApplyRecommendation={handleApplyRecommendation}
       />
    </div>
  );
}
