/**
 * Recurring task generator — runs daily at midnight UTC.
 *
 * For every active recurring daily task whose last_generated_date is not today,
 * it creates a fresh child task (status: pending) with the same fields,
 * then updates last_generated_date on the template.
 *
 * Recurrence patterns:
 *   daily     → every day
 *   weekdays  → Mon–Fri
 *   weekends  → Sat–Sun
 *   weekly    → same weekday as creation
 *   monthly   → same day-of-month as creation
 */
import cron from "node-cron";
import Task from "../models/Task.js";
import { logger } from "../utils/logger.js";

function shouldGenerateToday(pattern, templateCreatedAt, today) {
  const day = today.getDay(); // 0=Sun, 6=Sat

  switch (pattern) {
    case "daily":
      return true;
    case "weekdays":
      return day >= 1 && day <= 5;
    case "weekends":
      return day === 0 || day === 6;
    case "weekly":
      return day === new Date(templateCreatedAt).getDay();
    case "monthly":
      return today.getDate() === new Date(templateCreatedAt).getDate();
    default:
      return false;
  }
}

async function generateRecurringTasks() {
  try {
    const today = new Date();
    const todayDateStr = today.toISOString().slice(0, 10); // "YYYY-MM-DD"

    // Find all active recurring template tasks not yet generated today
    const templates = await Task.find({
      category: "daily",
      is_recurring: true,
      status: { $nin: ["deleted", "archived", "completed"] },
      $or: [
        { last_generated_date: null },
        {
          last_generated_date: {
            $lt: new Date(todayDateStr), // before today midnight
          },
        },
      ],
    });

    let created = 0;
    for (const template of templates) {
      if (!shouldGenerateToday(template.recurrence_pattern, template.created_at, today)) {
        continue;
      }

      // Create child task
      await Task.create({
        title: template.title,
        description: template.description,
        category: "daily",
        priority: template.priority,
        tags: template.tags,
        owner: template.owner,
        is_recurring: false, // child is not a template
        parent_recurring_task: template._id,
        status: "pending",
        order_index: null, // will be positioned by user
      });

      // Mark template as generated today
      template.last_generated_date = today;
      await template.save();
      created++;
    }

    if (created > 0) {
      logger.info(`[RecurringJob] Generated ${created} recurring tasks for ${todayDateStr}`);
    }
  } catch (err) {
    logger.error(`[RecurringJob] Error: ${err.message}`);
  }
}

export function startRecurringJob() {
  // Every day at 00:01 UTC
  cron.schedule("1 0 * * *", generateRecurringTasks, {
    timezone: "UTC",
    name: "recurring-task-generator",
  });
  logger.info("[RecurringJob] Started — runs daily at 00:01 UTC");
}
