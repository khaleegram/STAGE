
'use client';

import { useActionState, useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { updateSchedulingRules } from '@/app/settings/actions';
import { Separator } from '../ui/separator';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { Skeleton } from '../ui/skeleton';

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Saving Rules...' : 'Save Rules'}
    </Button>
  );
}

const defaultValues = {
    written_inv_per_student: 40,
    written_inv_min: 2,
    cbt_inv_small: 4,
    cbt_small_threshold: 200,
    cbt_inv_medium: 6,
    cbt_medium_threshold: 500,
    cbt_inv_large: 8,
};

export function SchedulingForm() {
  const { toast } = useToast();
  const [state, formAction] = useActionState(updateSchedulingRules, { success: false, message: '' });
  const [formValues, setFormValues] = useState(defaultValues);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const settingsRef = doc(db, 'system_settings', 'scheduling_rules');
    const unsubscribe = onSnapshot(settingsRef, (doc) => {
      if (doc.exists()) {
        setFormValues({ ...defaultValues, ...doc.data() });
      } else {
        setFormValues(defaultValues);
      }
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (state.message) {
      toast({
        title: state.success ? 'Success' : 'Error',
        description: state.message,
        variant: state.success ? 'default' : 'destructive',
      });
    }
  }, [state, toast]);
  
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormValues(prev => ({ ...prev, [name]: value }));
  };

  if (isLoading) {
      return (
          <div className="space-y-6">
              <Skeleton className="h-10 w-1/3" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-10 w-1/3" />
              <Skeleton className="h-20 w-full" />
          </div>
      )
  }

  return (
    <form action={formAction} className="space-y-8">
      <div>
        <h4 className="text-lg font-medium">Written Exam Invigilation</h4>
        <Separator className="my-2" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div className="space-y-2">
            <Label htmlFor="written_inv_per_student">Invigilator per Student Ratio</Label>
            <Input id="written_inv_per_student" name="written_inv_per_student" type="number" value={formValues.written_inv_per_student} onChange={handleChange} />
            <p className="text-xs text-muted-foreground">Sets a ratio of 1 invigilator per X students.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="written_inv_min">Minimum Invigilators</Label>
            <Input id="written_inv_min" name="written_inv_min" type="number" value={formValues.written_inv_min} onChange={handleChange} />
            <p className="text-xs text-muted-foreground">The minimum number of invigilators for any written exam.</p>
          </div>
        </div>
      </div>

      <div>
        <h4 className="text-lg font-medium">CBT Exam Invigilation</h4>
        <Separator className="my-2" />
         <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4 mt-4">
            {/* Small */}
            <div className="space-y-2">
                <Label htmlFor="cbt_inv_small">Invigilators (Small Exam)</Label>
                <Input id="cbt_inv_small" name="cbt_inv_small" type="number" value={formValues.cbt_inv_small} onChange={handleChange}/>
            </div>
            <div className="space-y-2 col-span-2">
                <Label htmlFor="cbt_small_threshold">Student Threshold (Small)</Label>
                <Input id="cbt_small_threshold" name="cbt_small_threshold" type="number" value={formValues.cbt_small_threshold} onChange={handleChange}/>
                 <p className="text-xs text-muted-foreground">Applies to exams with students up to this number.</p>
            </div>

            {/* Medium */}
            <div className="space-y-2">
                <Label htmlFor="cbt_inv_medium">Invigilators (Medium Exam)</Label>
                <Input id="cbt_inv_medium" name="cbt_inv_medium" type="number" value={formValues.cbt_inv_medium} onChange={handleChange}/>
            </div>
            <div className="space-y-2 col-span-2">
                <Label htmlFor="cbt_medium_threshold">Student Threshold (Medium)</Label>
                <Input id="cbt_medium_threshold" name="cbt_medium_threshold" type="number" value={formValues.cbt_medium_threshold} onChange={handleChange}/>
                <p className="text-xs text-muted-foreground">Applies to exams with students between small and this number.</p>
            </div>
            
            {/* Large */}
             <div className="space-y-2">
                <Label htmlFor="cbt_inv_large">Invigilators (Large Exam)</Label>
                <Input id="cbt_inv_large" name="cbt_inv_large" type="number" value={formValues.cbt_inv_large} onChange={handleChange}/>
                 <p className="text-xs text-muted-foreground mt-8">Applies to exams with students over the medium threshold.</p>
            </div>
         </div>
      </div>
      
      <div className="flex justify-end pt-4">
        <SubmitButton />
      </div>
    </form>
  );
}
