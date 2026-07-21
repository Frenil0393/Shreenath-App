import React from 'react';
import { motion } from 'motion/react';
import { RecordType } from '../types';
import { FileText, Shield, Activity, FileCheck, DollarSign } from 'lucide-react';

interface InstantMessageNavProps {
  activeFilter: RecordType;
  onFilterChange: (filter: RecordType) => void;
}

const FILTER_OPTIONS: { value: RecordType; label: string; icon: React.ReactNode }[] = [
  {
    value: 'insurance',
    label: 'Insurance',
    icon: <Shield className="h-4 w-4" />,
  },
  {
    value: 'puc',
    label: 'PUC',
    icon: <Activity className="h-4 w-4" />,
  },
  {
    value: 'fitness',
    label: 'Fitness',
    icon: <FileCheck className="h-4 w-4" />,
  },
  {
    value: 'registration',
    label: 'Registration',
    icon: <FileText className="h-4 w-4" />,
  },
  {
    value: 'pending',
    label: 'Pending',
    icon: <DollarSign className="h-4 w-4" />,
  },
];

const InstantMessageNav: React.FC<InstantMessageNavProps> = ({ activeFilter, onFilterChange }) => {
  return (
    <div className="relative flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
      {FILTER_OPTIONS.map(option => {
        const isActive = activeFilter === option.value;
        return (
          <motion.button
            key={option.value}
            onClick={() => onFilterChange(option.value)}
            className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-all ${
              isActive
                ? 'text-white shadow-lg shadow-ios-blue/30'
                : 'text-ios-gray-700 hover:bg-ios-gray-100 dark:text-ios-gray-300 dark:hover:bg-[#1c1c1e]'
            }`}
            whileTap={{ scale: 0.96 }}
            transition={{ duration: 0.15 }}
          >
            {isActive && (
              <motion.div
                layoutId="activeFilterBg"
                className="absolute inset-0 rounded-full bg-ios-blue dark:bg-ios-blue"
                transition={{
                  type: 'spring',
                  stiffness: 380,
                  damping: 30,
                }}
              />
            )}
            <span className="relative z-10 flex items-center gap-2">
              {option.icon}
              {option.label}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
};

export default InstantMessageNav;
