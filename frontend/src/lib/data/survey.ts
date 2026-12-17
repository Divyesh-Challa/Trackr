import { createClient } from "../supabase/client";
import type { Disappointment } from "../survey";

export type SurveyAnswers = {
  userId: string;
  disappointment: Disappointment;
  mainBenefit: string | null;
  improvement: string | null;
  whoBenefits: string | null;
};

export const saveSurveyResponse = (a: SurveyAnswers) =>
  createClient().from("survey_responses").insert({
    user_id: a.userId,
    disappointment: a.disappointment,
    main_benefit: a.mainBenefit,
    improvement: a.improvement,
    who_benefits: a.whoBenefits,
  });
