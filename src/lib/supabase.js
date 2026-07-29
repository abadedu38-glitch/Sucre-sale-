import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://ucarnesukpqchhbvtael.supabase.co";
const supabaseAnonKey = "sb_publishable_9I_dYpNE6-D7E3adcCV8tA_QAGMoQ-I";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
