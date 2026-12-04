import React from "react";
import { StyleSheet, View } from "react-native";
import { Body, Button, Card, Heading, Note } from "./components";
import { COPY } from "./copy";
import { space } from "./theme";

export interface PlanCardProps {
  /** True while a subscription is active. */
  unlimited: boolean;
  /** Free labels left. Shown on the free plan. */
  left: number;
  /** True on an iPhone or Android phone, where a store can answer. Restore and Manage need it. */
  canSell: boolean;
  /** Opens the paywall. Always offered on the free plan, at any label count. */
  onUpgrade: () => void;
  onRestore: () => void;
  onManage: () => void;
  /** A short message under the buttons, such as "No active plan was found to restore." */
  note?: string;
}

/**
 * The Your plan card in Settings. On the free plan it always carries an upgrade control, whether zero
 * labels or all thirty are used, so the plans are never hidden behind running out. Restore purchases
 * stays beside it. Both doors, this one and the print gate, open the same paywall.
 */
export function PlanCard({ unlimited, left, canSell, onUpgrade, onRestore, onManage, note }: PlanCardProps) {
  return (
    <Card style={styles.group}>
      <Heading first rule>{COPY.plan.title}</Heading>
      <Body>{unlimited ? COPY.plan.active : COPY.plan.free(left)}</Body>
      <View style={styles.help}>
        {unlimited ? (
          canSell ? <Button kind="secondary" label={COPY.plan.manage} onPress={onManage} /> : null
        ) : (
          <>
            <Button kind="primary" label={COPY.plan.upgrade} onPress={onUpgrade} />
            {canSell ? (
              <View style={styles.restore}>
                <Button kind="secondary" label={COPY.paywall.restore} onPress={onRestore} />
              </View>
            ) : null}
          </>
        )}
        {note ? <Note>{note}</Note> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: space.group },
  help: { marginTop: 8 },
  restore: { marginTop: 8 },
});
