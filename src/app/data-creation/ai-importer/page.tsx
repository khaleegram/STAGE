
'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Wand2, Loader2, ArrowRight } from 'lucide-react';
import { analyzeAcademicData } from '@/ai/flows/analyze-academic-data';
import { AnalyzeAcademicDataOutput, AnalyzedEntity } from '@/lib/types/ai-importer';
import { EntityTree } from '@/components/data-importer/entity-tree';
import { EditEntityModal } from '@/components/data-importer/edit-entity-modal';
import { saveAnalyzedData } from './actions';
import { Textarea } from '@/components/ui/textarea';

export default function AiImporterPage() {
  const [text, setText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<AnalyzeAcademicDataOutput | null>(null);
  const [entities, setEntities] = useState<AnalyzedEntity[]>([]);
  const [entityToEdit, setEntityToEdit] = useState<AnalyzedEntity | null>(null);
  const [instructions, setInstructions] = useState('');
  const { toast } = useToast();

  const handleProcessText = async () => {
    if (!text) {
      toast({ title: 'No text provided', description: 'Please paste some text to process.', variant: 'destructive' });
      return;
    }

    setIsLoading(true);
    setAnalysisResult(null);
    setEntities([]);

    try {
      const aiResult = await analyzeAcademicData({ text, instructions });
      setAnalysisResult(aiResult);
      setEntities(aiResult.entities);
      toast({ title: 'Analysis Complete', description: 'The AI has processed your document.' });
    } catch (error: any) {
      console.error('Error processing file:', error);
      toast({
        title: 'An Error Occurred',
        description: error.message || 'Failed to process the document with AI.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveData = async () => {
    if (entities.length === 0) return;
    setIsSaving(true);
    try {
      const saveResult = await saveAnalyzedData(entities);
      toast({
        title: saveResult.success ? 'Success!' : 'Error',
        description: saveResult.message,
        variant: saveResult.success ? 'default' : 'destructive',
        duration: 9000
      });
      if (saveResult.success) {
        setAnalysisResult(null);
        setEntities([]);
        setText('');
      }
    } catch (error: any) {
       toast({
        title: 'An Unexpected Error Occurred',
        description: error.message || 'Failed to save the data.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEntity = (entityId: string) => {
    setEntities(currentEntities => {
        const entityMap = new Map(currentEntities.map(e => [e.id, e]));
        const childrenIdsToDelete = new Set<string>();

        function findChildren(id: string) {
            childrenIdsToDelete.add(id);
            currentEntities.forEach(e => {
                if(e.parentId === id) {
                    findChildren(e.id);
                }
            })
        }
        findChildren(entityId);
        
        return currentEntities.filter(e => !childrenIdsToDelete.has(e.id));
    });
  };

  const handleUpdateEntity = (updatedEntity: AnalyzedEntity) => {
      setEntities(currentEntities => 
          currentEntities.map(e => e.id === updatedEntity.id ? updatedEntity : e)
      );
      setEntityToEdit(null);
  };


  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>AI Smart Importer</CardTitle>
          <CardDescription>
            Paste in academic data from a document. The AI will analyze it, identify entities, and infer their relationships.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
            <div>
                <label htmlFor="data-paste" className="text-sm font-medium">Academic Data</label>
                <Textarea
                    id="data-paste"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Paste your text here... e.g., College of Science\n  Department of Physics\n    B.Sc. Physics\n      100 Level - 50 students"
                    className="mt-1 min-h-[250px] font-mono text-xs"
                />
            </div>
          <div>
            <label htmlFor="instructions" className="text-sm font-medium">Optional Instructions</label>
            <Textarea 
              id="instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., 'Only extract courses from the Computer Science department.' or 'Ignore any data from the first page.'"
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">Provide specific instructions to help guide the AI's analysis.</p>
          </div>
          <div className="flex justify-end">
            <Button onClick={handleProcessText} disabled={!text || isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Wand2 className="mr-2 h-4 w-4" />
                  Analyze with AI
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      
      {analysisResult && (
        <Card>
            <CardHeader>
                <CardTitle>Analysis Result</CardTitle>
                <CardDescription>Review, edit, or delete items as needed, then save the final structure to the database.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div>
                    <h3 className="font-semibold mb-2">AI Summary</h3>
                    <p className="text-sm bg-muted p-4 rounded-md">{analysisResult.summary}</p>
                </div>

                <div>
                    <h3 className="font-semibold mb-2">Detected Hierarchy ({entities.length} entities)</h3>
                    <div className="border rounded-md p-4 max-h-[60vh] overflow-y-auto">
                      <EntityTree 
                        entities={entities} 
                        onEdit={setEntityToEdit} 
                        onDelete={handleDeleteEntity}
                      />
                    </div>
                </div>

                 <div className="flex justify-end border-t pt-4">
                    <Button onClick={handleSaveData} disabled={isSaving || entities.length === 0}>
                        {isSaving ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                Saving to Database...
                            </>
                        ) : (
                            <>
                                Save to Database <ArrowRight className="ml-2 h-4 w-4" />
                            </>
                        )}
                    </Button>
                </div>
            </CardContent>
        </Card>
      )}

      {entityToEdit && (
        <EditEntityModal 
            entity={entityToEdit}
            onClose={() => setEntityToEdit(null)}
            onSave={handleUpdateEntity}
        />
      )}

    </div>
  );
}
