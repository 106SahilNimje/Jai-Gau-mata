"use client";



import { NotificationProvider } from "@/components/NotificationProvider";

import { CallNotificationHandler } from "@/components/CallNotificationHandler";

import { ActiveChatProvider } from "@/contexts/ActiveChatContext";

import { ActiveCallProvider } from "@/contexts/ActiveCallContext";



export function DashboardShell({ children }: { children: React.ReactNode }) {

  return (

    <ActiveChatProvider>

      <ActiveCallProvider>

        <NotificationProvider>

          <CallNotificationHandler />

          {children}

        </NotificationProvider>

      </ActiveCallProvider>

    </ActiveChatProvider>

  );

}

