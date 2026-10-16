export type TradeType = 
  | 'CIVIL' 
  | 'ELECTRICAL' 
  | 'PLUMBING' 
  | 'CARPENTRY' 
  | 'FALSE_CEILING' 
  | 'PAINTING' 
  | 'MODULAR' 
  | 'FLOORING' 
  | 'HVAC'
  | 'STRUCTURE';

export interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string;
}

export interface TradeProgressInput {
  trade: TradeType;
  progress_percentage: number;
  workers_count: number;
}