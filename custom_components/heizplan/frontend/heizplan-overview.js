/* Heizplan – hält die Verknüpfung „Heizung“ auf der Übersicht aktuell.
 * Home Assistant liest die Verknüpfungen nur beim ersten Öffnen und behält die Seite danach im Speicher.
 * Greift auf Interna der Übersicht zu (_config, _setLovelace); ändern die sich, passiert hier einfach nichts
 * und die Kachel zeigt den Stand vom Laden der Seite.
 */
customElements.whenDefined("ha-panel-home").then(() => {
  const proto = customElements.get("ha-panel-home").prototype;
  // „updated“ statt connectedCallback: dessen Ersatz nach der Registrierung ruft der Browser nicht auf
  const updated = proto.updated;
  proto.updated = function (changed) {
    if (updated) updated.call(this, changed);
    if (this.__heizplan || !this.hass || typeof this._setLovelace !== "function") return;
    this.__heizplan = this.hass.connection.subscribeMessage(async ({ value }) => {
      await this._loadConfigPromise;
      const next = value || {};
      if (JSON.stringify(next.shortcuts) === JSON.stringify(this._config?.shortcuts)) return;
      this._config = { ...this._config, shortcuts: next.shortcuts };
      await this._setLovelace();
    }, { type: "frontend/subscribe_system_data", key: "home" });
  };
});
